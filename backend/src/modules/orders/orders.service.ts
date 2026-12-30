import type { PoolConnection } from "mysql2/promise";
import { allocate } from "../../allocate.ts";
import { endOfBusinessDay } from "../../business-days.ts";
import { withTransaction } from "../../db.ts";
import { cancelPayment, confirmPayment } from "../../external/payment.ts";
import { formatDate } from "../../format-date.ts";
import { AppError } from "../../middlewares/error.ts";
import { newNumber } from "../../new-number.ts";
import { findAddresses } from "../addresses/addresses.repository.ts";
import { notify } from "../notifications/notifications.service.ts";
import { findPointBalance } from "../points/points.repository.ts";
import { restorePoints, usePoints } from "../points/points.service.ts";
import { markOffersUsed } from "../price-offers/price-offers.repository.ts";
import { withOfferPrices } from "../price-offers/price-offers.service.ts";
import { lockActiveUser } from "../users/account.service.ts";
import { lockUser } from "../users/users.repository.ts";
import { findOrderProducts } from "./order-preview.repository.ts";
import { type OrderLine, quoteOrder } from "./order-quote.ts";
import {
  claimPayment,
  deleteCartItems,
  findExpiredOrders,
  findOrder,
  findSellersToShip,
  holdProduct,
  insertDelivery,
  insertOrder,
  insertOrderItem,
  lockBuyerAndSellers,
  lockProducts,
  markFailed,
  markPaid,
  type Order,
  releaseProduct,
  returnStock,
  sellProduct,
  takeStock,
} from "./orders.repository.ts";
import { findPendingOrders, type PendingOrder } from "./pending-orders.repository.ts";

export type OrderInput = {
  items: OrderLine[];
  point: number;
  addressId: number;
  recipient: string;
  phone: string;
  deliveryMessage: string | null;
};

const SHIP_DAYS = 3; // 회원 중고는 주문일로부터 영업일 3일 안에 보낸다 (FR-MK-04)

const orderClosed = () =>
  new AppError(409, "ORDER_CLOSED", "결제 시간이 지났거나 취소된 주문입니다. 다시 결제해 주세요.");

// 결제 대기 주문을 만든다 (FR-OR-08, FR-OR-09). 재고와 적립금을 먼저 빼고 중고 상품을 10분 동안 잡는다.
export async function createOrder(userId: number, input: OrderInput): Promise<Order> {
  const productIds = input.items.map((item) => item.productId);
  const address = (await findAddresses(userId)).find((found) => found.id === input.addressId);
  if (!address) throw new AppError(404, "ADDRESS_NOT_FOUND", "배송지를 다시 선택해 주세요.");
  // 제목과 판매자처럼 바뀌지 않는 값만 여기서 쓴다. 가격, 상태, 묶음 할인은 잠근 뒤에 다시 읽는다.
  const details = await findOrderProducts(productIds);
  const sellerIds = details.flatMap((product) => product.sellerId ?? []);

  const { id, replaced } = await withTransaction(async (conn) => {
    const bundleDiscounts = await lockBuyerAndSellers(conn, userId, sellerIds);
    await lockActiveUser(conn, userId);
    // 같은 상품을 결제하다 만 주문이 있으면 되돌리고 새로 진행한다.
    const replaced = (await findPendingOrders(userId, conn)).filter((order) =>
      order.items.some((item) => productIds.includes(item.productId)),
    );
    await lockProducts(conn, [...productIds, ...replaced.flatMap((order) => order.items.map((item) => item.productId))]);
    for (const order of replaced) await failOrder(conn, order);

    const current = await lockProducts(conn, productIds);
    const merged = details.flatMap((detail) => {
      const now = current.find((product) => product.productId === detail.productId);
      return now ? { ...detail, ...now, bundleDiscount: bundleDiscounts.get(detail.sellerId ?? 0) ?? null } : [];
    });
    // 수락된 가격 제안이 있으면 그 가격으로 산다 (FR-MK-17).
    const products = await withOfferPrices(userId, merged, conn);
    const quote = quoteOrder(userId, input.items, products, {
      amount: input.point,
      balance: await findPointBalance(userId, conn),
    });

    const id = await insertOrder(conn, {
      ...quote,
      orderNo: newNumber(),
      userId,
      recipient: input.recipient,
      phone: input.phone,
      zipcode: address.zipcode,
      address: `${address.address} ${address.addressDetail}`.slice(0, 400),
      deliveryMessage: input.deliveryMessage,
    });
    await usePoints(conn, userId, id, input.point);

    // 묶음 할인은 판매자마다 나누고, 적립금은 할인을 뺀 금액의 비율로 주문 전체에 나눈다.
    const paid = quote.groups.flatMap(({ items, discountAmount }) => {
      const amounts = items.map((item) => item.price * item.quantity);
      const discounts = allocate(discountAmount, amounts);
      return items.map(({ productId }, i) => ({ productId, discount: discounts[i]!, amount: amounts[i]! - discounts[i]! }));
    });
    const points = allocate(input.point, paid.map((item) => item.amount));
    for (const group of quote.groups) {
      const deliveryId = await insertDelivery(conn, {
        orderId: id,
        sellerId: group.sellerId,
        shippingFee: group.shippingFee,
        discount: group.discountAmount,
        shipDeadline: group.sellerId === null ? null : endOfBusinessDay(new Date(), SHIP_DAYS),
      });
      for (const item of group.items) {
        const taken =
          item.type === "NEW"
            ? await takeStock(conn, item.productId, item.quantity)
            : await holdProduct(conn, item.productId, userId);
        if (!taken) throw new AppError(409, "NOT_PURCHASABLE", `${item.title}: 지금 살 수 없는 상품입니다.`);
        const index = paid.findIndex((one) => one.productId === item.productId);
        const shares = { discount: paid[index]!.discount, pointUsed: points[index]! };
        await insertOrderItem(conn, { ...item, ...shares, orderId: id, deliveryId });
      }
    }

    // 낼 돈이 없으면 결제 API를 부르지 않고 바로 끝낸다.
    if (quote.payAmount === 0) await completeOrder(conn, userId, id, "적립금");
    return { id, replaced };
  });
  for (const order of replaced) await cancelPaymentOf(order);
  const order = await getOrder(userId, id);
  if (order.status === "PAID") await notifySellers(order);
  return order;
}

// 결제완료된 주문을 판매 회원에게 알린다 (FR-MK-03).
async function notifySellers({ id, orderNo }: Order): Promise<void> {
  for (const { sellerId, shipDeadline } of await findSellersToShip(id)) {
    await notify([sellerId], {
      type: "TRADE",
      title: "상품 판매",
      content: `주문번호 ${orderNo}의 상품이 판매되었습니다. ${formatDate(shipDeadline)}까지 발송해 주세요.`,
      linkPath: "/my-shop/orders",
    });
  }
}

async function getOrder(userId: number, id: number): Promise<Order> {
  const order = await findOrder(userId, id);
  if (!order) throw new AppError(404, "ORDER_NOT_FOUND", "주문을 찾을 수 없습니다.");
  return order;
}

// 결제창이 준 번호로 결제를 확인하고 주문을 끝낸다 (FR-OR-09, FR-OR-10).
export async function payOrder(userId: number, id: number, paymentKey: string): Promise<Order> {
  const order = await getOrder(userId, id);
  if (!(await claimPayment(id, paymentKey).catch(rejectUsedKey))) {
    const now = await getOrder(userId, id);
    if (now.status === "PAID") return now;
    const pending = (await findPendingOrders(userId)).find((found) => found.id === id);
    if (pending?.paymentKey) throw new AppError(409, "PAYMENT_IN_PROGRESS", "이미 결제를 처리하고 있습니다.");
    throw orderClosed();
  }

  let payment;
  try {
    payment = await confirmPayment({ paymentKey, orderNo: order.orderNo, amount: order.payAmount });
  } catch (error) {
    // 답을 받지 못했을 뿐 결제됐을 수도 있으므로 결제 취소도 요청한다.
    await failAndCancel(userId, id, paymentKey);
    throw error;
  }
  if (!payment.success) {
    await failOrderById(userId, id);
    throw new AppError(409, "PAYMENT_FAILED", "결제에 실패했습니다. 결제 수단을 확인하고 다시 시도해 주세요.");
  }

  const { method } = payment;
  try {
    await withTransaction(async (conn) => {
      await lockUser(conn, userId);
      await completeOrder(conn, userId, id, method);
    });
  } catch (error) {
    // 결제하는 동안 10분이 지났거나 저장하지 못했다. 이미 결제완료로 저장됐으면 그대로 둔다.
    if ((await getOrder(userId, id)).status !== "PAID") {
      await failAndCancel(userId, id, paymentKey);
      if (error instanceof AppError) {
        throw new AppError(409, "ORDER_CLOSED", "결제 시간이 지나 결제를 취소했습니다. 다시 결제해 주세요.");
      }
      throw error;
    }
  }
  const paid = await getOrder(userId, id);
  await notifySellers(paid);
  return paid;
}

// 회원이 결제창에서 취소했다.
export async function cancelOrderPayment(userId: number, id: number): Promise<void> {
  const failed = await failOrderById(userId, id);
  if (failed) await cancelPaymentOf(failed);
  else if ((await getOrder(userId, id)).status === "PAID") {
    throw new AppError(409, "ALREADY_PAID", "이미 결제가 완료된 주문입니다.");
  }
}

// 예약 작업: 10분 안에 결제하지 않은 주문을 되돌린다 (FR-OR-08). 한 주문이 실패해도 나머지는 계속한다.
export async function expireOrders(): Promise<void> {
  for (const { id, userId } of await findExpiredOrders()) {
    try {
      const failed = await failOrderById(userId, id);
      if (failed) await cancelPaymentOf(failed);
    } catch (error) {
      console.error(`결제 대기 주문 만료 실패: ${id}`, error);
    }
  }
}

// 결제 번호는 주문 하나에만 쓸 수 있다.
function rejectUsedKey(error: unknown): never {
  if ((error as { code?: string }).code !== "ER_DUP_ENTRY") throw error;
  throw new AppError(409, "PAYMENT_KEY_USED", "이미 사용한 결제입니다. 다시 결제해 주세요.");
}

// 결제완료로 바꾸고 중고 상품을 판매 완료로 바꾼다. 회원을 잠근 뒤에 부른다.
async function completeOrder(conn: PoolConnection, userId: number, id: number, method: string): Promise<void> {
  const order = (await findPendingOrders(userId, conn)).find((found) => found.id === id);
  if (!order || !(await markPaid(conn, id, method))) throw orderClosed();
  for (const item of order.items) {
    if (item.type !== "NEW" && !(await sellProduct(conn, item.productId, userId))) throw orderClosed();
  }
  await markOffersUsed(conn, id);
  await deleteCartItems(conn, userId, order.items.map((item) => item.productId));
}

// 결제 실패로 바꾸고 재고, 중고 상품, 적립금을 되돌린다. 결제 대기일 때만 바꾸므로 두 번 되돌리지 않는다.
async function failOrder(conn: PoolConnection, order: PendingOrder): Promise<void> {
  if (!(await markFailed(conn, order.id))) return;
  for (const { productId, type, quantity } of order.items) {
    if (type === "NEW") await returnStock(conn, productId, quantity);
    else await releaseProduct(conn, productId, order.userId);
  }
  await restorePoints(conn, order.userId, order.id, order.pointUsed);
}

// 되돌린 주문을 돌려준다. 결제 대기가 아니면 null
function failOrderById(userId: number, id: number): Promise<PendingOrder | null> {
  return withTransaction(async (conn) => {
    await lockUser(conn, userId);
    const order = (await findPendingOrders(userId, conn)).find((found) => found.id === id);
    if (!order) return null;
    await failOrder(conn, order);
    return order;
  });
}

async function failAndCancel(userId: number, id: number, paymentKey: string): Promise<void> {
  await failOrderById(userId, id);
  await cancelPaymentOf({ id, paymentKey });
}

// 결제를 확인하던 주문이면 결제 API에 취소를 요청한다. 실패하면 기록만 남긴다.
async function cancelPaymentOf(order: { id: number; paymentKey: string | null }): Promise<void> {
  if (!order.paymentKey) return;
  try {
    await cancelPayment(order.paymentKey);
  } catch {
    console.error(`결제 취소를 확인해야 하는 주문: ${order.id}`);
  }
}
