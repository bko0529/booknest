import type { PoolConnection } from "mysql2/promise";
import { withTransaction } from "../../db.ts";
import { refundPayment } from "../../external/payment.ts";
import { AppError } from "../../middlewares/error.ts";
import { restorePoints } from "../points/points.service.ts";
import { lockUser } from "../users/users.repository.ts";
import {
  changeDelivery,
  type DeliveryState,
  type OrderItemState,
  type RefundTarget,
  resellProduct,
} from "./order-refund.repository.ts";
import { returnStock } from "./orders.repository.ts";
import type { Refund } from "./refund.ts";

type PayBack = {
  target: RefundTarget;
  item: OrderItemState;
  refund: Pick<Refund, "refundAmount" | "refundPoint">;
  before: DeliveryState;
  after: DeliveryState;
  requestId: string;
  restock: boolean; // 상품을 다시 팔 수 있는지
  undo: (conn: PoolConnection) => Promise<boolean>; // 상품의 상태를 환불하기 전으로 되돌린다
};

// 취소나 반품을 저장한 뒤 돈을 돌려준다. 취소와 반품이 함께 쓴다.
//
// 1. 결제 API로 환불한다. 실패하면 저장한 것을 되돌리고 다시 시도하라고 안내한다 (FR-ES-08).
// 2. 재고와 적립금을 돌려준다.
export async function payBack(userId: number, work: PayBack): Promise<void> {
  const refunded = await requestRefund(work).then(
    () => true,
    async (error) => {
      if (await undoSaved(userId, work)) throw error;
      return false;
    },
  );
  await returnGoods(userId, work);
  if (!refunded) {
    throw new AppError(503, "REFUND_DELAYED", "처리는 마쳤지만 환불이 늦어지고 있습니다. 확인한 뒤 환불해 드리겠습니다.");
  }
}

async function requestRefund({ target, refund: { refundAmount }, requestId }: PayBack): Promise<void> {
  // 적립금만으로 산 상품은 결제 수단으로 돌려줄 돈이 없다.
  if (refundAmount === 0) return;
  await refundPayment({ paymentKey: target.paymentKey!, amount: refundAmount, requestId });
}

// 환불하지 못했으면 없던 일로 한다. 그사이 같은 배송이 발송됐거나 다른 상품도 환불했으면
// 되돌릴 수 없으므로 그대로 두고, 환불을 확인하도록 기록한다.
async function undoSaved(userId: number, { target, item, before, after, undo }: PayBack): Promise<boolean> {
  try {
    await withTransaction(async (conn) => {
      await lockUser(conn, userId);
      const undone = (await changeDelivery(conn, target.deliveryId, after, before)) && (await undo(conn));
      if (!undone) throw new Error("그사이 배송이 바뀌었습니다.");
    });
    return true;
  } catch (error) {
    console.error(`환불을 확인해야 하는 주문 상품: ${item.id}`, error);
    return false;
  }
}

async function returnGoods(userId: number, { target, item, refund, restock }: PayBack): Promise<void> {
  try {
    await withTransaction(async (conn) => {
      await lockUser(conn, userId);
      if (restock && item.type === "NEW") await returnStock(conn, item.productId, item.quantity);
      if (restock && item.type !== "NEW") await resellProduct(conn, item.productId);
      await restorePoints(conn, userId, target.orderId, refund.refundPoint);
    });
  } catch (error) {
    console.error(`재고와 적립금을 돌려줘야 하는 주문 상품: ${item.id}`);
    throw error;
  }
}
