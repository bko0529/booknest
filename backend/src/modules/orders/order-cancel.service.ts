import type { PoolConnection } from "mysql2/promise";
import { withTransaction } from "../../db.ts";
import { refundPayment } from "../../external/payment.ts";
import { AppError } from "../../middlewares/error.ts";
import { restorePoints } from "../points/points.service.ts";
import { lockUser } from "../users/users.repository.ts";
import {
  changeDelivery,
  type DeliveryState,
  findCancelTarget,
  findItemStates,
  markItemCanceled,
  resellProduct,
  undoItemCancel,
} from "./order-cancel.repository.ts";
import { returnStock } from "./orders.repository.ts";
import { calculateCancelRefund } from "./refund.ts";

// 취소할 수 있는지 확인하고 돌려줄 금액을 계산한다. 미리 보기와 실제 취소가 함께 쓴다.
async function quoteCancel(userId: number, itemId: number, conn?: PoolConnection) {
  const target = await findCancelTarget(userId, itemId, conn);
  if (!target) throw new AppError(404, "ORDER_ITEM_NOT_FOUND", "주문한 상품을 찾을 수 없습니다.");
  const items = await findItemStates(target.orderId, conn);
  const item = items.find((found) => found.id === itemId)!;
  if (item.status === "CANCELED") throw new AppError(409, "ALREADY_CANCELED", "이미 취소한 상품입니다.");
  if (item.status !== "ORDERED" || !["READY", "PREPARING"].includes(target.deliveryStatus)) {
    throw new AppError(
      409,
      "ALREADY_SHIPPED",
      "이미 발송한 상품은 취소할 수 없습니다. 배송이 완료된 뒤 반품을 요청해 주세요.",
    );
  }

  const remaining = items.filter(
    (other) => other.id !== itemId && other.deliveryId === target.deliveryId && other.status === "ORDERED",
  );
  const refunded = items.reduce((sum, other) => sum + (other.refundAmount ?? 0), 0);
  const { shippingFee, ...refund } = calculateCancelRefund(item, {
    sellerId: target.sellerId,
    remaining,
    shippingFee: target.shippingFee,
    refundable: target.payAmount - refunded,
  });
  const before: DeliveryState = { status: target.deliveryStatus, shippingFee: target.shippingFee };
  // 보낼 상품이 남지 않으면 배송도 취소한다.
  const after: DeliveryState = { status: remaining.length > 0 ? before.status : "CANCELED", shippingFee };
  return { target, item, refund, before, after };
}
type CancelQuote = Awaited<ReturnType<typeof quoteCancel>>;

export async function getCancelPreview(userId: number, itemId: number) {
  const { target, item, refund } = await quoteCancel(userId, itemId);
  return { orderId: target.orderId, title: item.title, quantity: item.quantity, ...refund };
}

// 발송 전의 상품 하나를 취소한다 (FR-PO-03).
//
// 1. 취소로 바꿔서 발송되지 않게 한다.
// 2. 결제 API로 환불한다. 실패하면 1번을 되돌리고 다시 시도하라고 안내한다 (FR-ES-08).
// 3. 재고와 적립금을 돌려준다.
export async function cancelItem(userId: number, itemId: number) {
  const quote = await withTransaction(async (conn) => {
    await lockUser(conn, userId);
    const quote = await quoteCancel(userId, itemId, conn);
    const { target, refund, before, after } = quote;
    const saved =
      (await markItemCanceled(conn, itemId, refund.refundAmount, refund.refundPoint)) &&
      (await changeDelivery(conn, target.deliveryId, before, after));
    if (!saved) throw new AppError(409, "ORDER_CHANGED", "주문 상태가 바뀌었습니다. 새로고침한 뒤 확인해 주세요.");
    return quote;
  });

  const refunded = await refund(quote).catch(async (error) => {
    if (await undoCancel(userId, quote)) throw error;
    return false;
  });
  await returnGoods(userId, quote);
  if (!refunded) {
    throw new AppError(503, "REFUND_DELAYED", "상품은 취소했지만 환불이 늦어지고 있습니다. 확인한 뒤 환불해 드리겠습니다.");
  }
  return quote.refund;
}

async function refund({ target, item, refund: { refundAmount } }: CancelQuote): Promise<true> {
  // 적립금만으로 산 상품은 결제 수단으로 돌려줄 돈이 없다.
  if (refundAmount > 0) {
    await refundPayment({ paymentKey: target.paymentKey!, amount: refundAmount, requestId: `cancel-${item.id}` });
  }
  return true;
}

// 환불하지 못했으면 취소를 없던 일로 한다. 그사이 같은 배송이 발송됐거나 다른 상품도 취소했으면
// 되돌릴 수 없으므로 취소를 유지하고, 환불을 확인하도록 기록한다.
async function undoCancel(userId: number, { target, item, before, after }: CancelQuote): Promise<boolean> {
  try {
    await withTransaction(async (conn) => {
      await lockUser(conn, userId);
      const undone =
        (await changeDelivery(conn, target.deliveryId, after, before)) && (await undoItemCancel(conn, item.id));
      if (!undone) throw new Error("그사이 배송이 바뀌었습니다.");
    });
    return true;
  } catch (error) {
    console.error(`환불을 확인해야 하는 주문 상품: ${item.id}`, error);
    return false;
  }
}

async function returnGoods(userId: number, { target, item, refund: { refundPoint } }: CancelQuote): Promise<void> {
  try {
    await withTransaction(async (conn) => {
      await lockUser(conn, userId);
      if (item.type === "NEW") await returnStock(conn, item.productId, item.quantity);
      else await resellProduct(conn, item.productId);
      await restorePoints(conn, userId, target.orderId, refundPoint);
    });
  } catch (error) {
    console.error(`재고와 적립금을 돌려줘야 하는 주문 상품: ${item.id}`);
    throw error;
  }
}
