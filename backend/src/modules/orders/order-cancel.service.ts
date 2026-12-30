import type { PoolConnection } from "mysql2/promise";
import { allocate } from "../../allocate.ts";
import { withTransaction } from "../../db.ts";
import { AppError } from "../../middlewares/error.ts";
import { lockUser } from "../users/users.repository.ts";
import { markItemCanceled, undoItemCancel, updateItemDiscount } from "./order-cancel.repository.ts";
import {
  changeDelivery,
  type DeliveryState,
  deliveryState,
  findItemStates,
  findRefundTarget,
  type RefundTarget,
} from "./order-refund.repository.ts";
import { payBack } from "./order-refund.service.ts";
import { calculateCancelRefund } from "./refund.ts";

// 취소할 수 있는지 확인하고 돌려줄 금액을 계산한다. 미리 보기와 실제 취소가 함께 쓴다.
async function quoteCancel(userId: number, itemId: number, conn?: PoolConnection) {
  const target = await findRefundTarget(userId, itemId, conn);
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
  const { shippingFee, discount, ...refund } = calculateCancelRefund(item, {
    sellerId: target.sellerId,
    remaining,
    shippingFee: target.shippingFee,
    discount: target.discount,
    refundable: target.payAmount - refunded,
  });
  const before = deliveryState(target);
  // 보낼 상품이 남지 않으면 배송도 취소한다.
  const after: DeliveryState = { status: remaining.length > 0 ? before.status : "CANCELED", shippingFee, discount };
  return { target, item, refund, before, after };
}

export async function getCancelPreview(userId: number, itemId: number) {
  const { target, item, refund } = await quoteCancel(userId, itemId);
  return { orderId: target.orderId, title: item.title, quantity: item.quantity, ...refund };
}

// 발송 전의 상품 하나를 취소한다 (FR-PO-03). 중고 상품은 다시 판매한다.
export const cancelItem = (userId: number, itemId: number) => cancel(userId, itemId, true);

// 판매 회원이 보내지 않은 상품을 취소한다 (FR-MK-05). 상품은 다시 팔지 않고 거래 취소로 남긴다.
export const cancelUnshippedItem = (userId: number, itemId: number) => cancel(userId, itemId, false);

// 묶음 할인을 배송에 남은 상품에 다시 나눈다 (FR-MK-19). 할인받지 않은 배송이면 아무것도 하지 않는다.
async function shareDiscount(conn: PoolConnection, target: RefundTarget, discount: number): Promise<void> {
  if (target.discount === 0) return;
  const items = (await findItemStates(target.orderId, conn)).filter(
    (item) => item.deliveryId === target.deliveryId && item.status === "ORDERED",
  );
  if (items.length === 0) return;
  const shares = allocate(discount, items.map((item) => item.price * item.quantity));
  for (const [i, item] of items.entries()) await updateItemDiscount(conn, item.id, shares[i]!);
}

// 먼저 취소로 바꿔서 발송되지 않게 한 뒤 환불한다.
async function cancel(userId: number, itemId: number, restock: boolean) {
  const quote = await withTransaction(async (conn) => {
    await lockUser(conn, userId);
    const quote = await quoteCancel(userId, itemId, conn);
    const { target, refund, before, after } = quote;
    const saved =
      (await markItemCanceled(conn, itemId, refund.refundAmount, refund.refundPoint)) &&
      (await changeDelivery(conn, target.deliveryId, before, after));
    if (!saved) throw new AppError(409, "ORDER_CHANGED", "주문 상태가 바뀌었습니다. 새로고침한 뒤 확인해 주세요.");
    await shareDiscount(conn, target, after.discount);
    return quote;
  });
  await payBack(userId, {
    ...quote,
    requestId: `cancel-${itemId}`,
    restock,
    undo: async (conn) => {
      const undone = await undoItemCancel(conn, itemId);
      if (undone) await shareDiscount(conn, quote.target, quote.before.discount);
      return undone;
    },
  });
  return quote.refund;
}
