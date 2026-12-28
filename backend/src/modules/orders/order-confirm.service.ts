import { withTransaction } from "../../db.ts";
import { AppError } from "../../middlewares/error.ts";
import { calculateEarnedPoints, earnPoints } from "../points/points.service.ts";
import { createSettlement } from "../settlements/settlements.service.ts";
import { lockUser } from "../users/users.repository.ts";
import { findItemsToConfirm, markConfirmed } from "./order-confirm.repository.ts";
import { findItemStates, findRefundTarget } from "./order-refund.repository.ts";

const reasons: Record<string, string> = {
  CONFIRMED: "이미 구매확정한 상품입니다.",
  RETURN_REQUESTED: "처리 중인 반품 요청이 있어 구매확정할 수 없습니다.",
  DISPUTED: "처리 중인 분쟁이 있어 구매확정할 수 없습니다.",
  CANCELED: "취소한 상품은 구매확정할 수 없습니다.",
  REFUNDED: "환불한 상품은 구매확정할 수 없습니다.",
  ORDERED: "배송이 완료된 뒤 구매확정할 수 있습니다.",
};

// 상품 하나를 구매확정하고 적립금을 준다 (FR-PO-05, FR-PO-06). 회원 중고이면 판매 회원의 정산을 만든다 (FR-MK-07).
// 반품 요청과 동시에 처리되지 않게 회원을 먼저 잠근다.
export async function confirmItem(userId: number, itemId: number): Promise<{ earnedPoint: number }> {
  return withTransaction(async (conn) => {
    await lockUser(conn, userId);
    const target = await findRefundTarget(userId, itemId, conn);
    if (!target) throw new AppError(404, "ORDER_ITEM_NOT_FOUND", "주문한 상품을 찾을 수 없습니다.");
    const item = (await findItemStates(target.orderId, conn)).find((found) => found.id === itemId)!;
    if (!(await markConfirmed(conn, itemId))) throw new AppError(409, "NOT_CONFIRMABLE", reasons[item.status]!);
    const earnedPoint = calculateEarnedPoints({ ...item, sellerId: target.sellerId });
    await earnPoints(conn, userId, target.orderId, earnedPoint);
    if (target.sellerId !== null) await createSettlement(conn, target.sellerId, itemId);
    return { earnedPoint };
  });
}

// 예약 작업: 배송완료 후 7일이 지난 상품을 확정한다. 하나가 실패해도 나머지는 확정하고, 실패한 것은 다음 시각에 다시 한다.
export async function confirmDeliveredItems(): Promise<void> {
  for (const { id, userId } of await findItemsToConfirm()) {
    try {
      await confirmItem(userId, id);
    } catch (error) {
      // 그사이 회원이 직접 확정했으면 문제가 아니다.
      if (!(error instanceof AppError)) console.error(`자동 구매확정 실패: 주문 상품 ${id}`, error);
    }
  }
}
