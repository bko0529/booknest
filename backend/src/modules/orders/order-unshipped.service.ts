import { withTransaction } from "../../db.ts";
import { formatDate } from "../../format-date.ts";
import { AppError } from "../../middlewares/error.ts";
import { notify } from "../notifications/notifications.service.ts";
import { cancelUnshippedItem } from "./order-cancel.service.ts";
import { addWarning, findUnshipped, type UnshippedDelivery, type Warning } from "./order-unshipped.repository.ts";

// 예약 작업: 발송 기한이 지난 회원 중고 주문을 취소하고 전액 환불한다 (FR-MK-05).
// 하나가 실패해도 나머지는 계속하고, 환불하지 못한 것은 다음 시각에 다시 한다.
export async function cancelUnshippedDeliveries(): Promise<void> {
  for (const delivery of await findUnshipped()) {
    try {
      const refunded = await cancelAll(delivery);
      const warning = await withTransaction((conn) => addWarning(conn, delivery.sellerId));
      await notifyCanceled(delivery, refunded, warning);
    } catch (error) {
      console.error(`미발송 자동 취소 실패: 배송 ${delivery.id}`, error);
    }
  }
}

// 상품을 하나씩 모두 취소한다. 취소는 했지만 환불이 늦어진 상품이 있으면 false
async function cancelAll({ userId, itemIds }: UnshippedDelivery): Promise<boolean> {
  let refunded = true;
  for (const itemId of itemIds) {
    try {
      await cancelUnshippedItem(userId, itemId);
    } catch (error) {
      if (!(error instanceof AppError && error.code === "REFUND_DELAYED")) throw error;
      refunded = false;
    }
  }
  return refunded;
}

async function notifyCanceled(
  { userId, sellerId, orderId, orderNo }: UnshippedDelivery,
  refunded: boolean,
  { warnings, restrictedUntil }: Warning,
): Promise<void> {
  const refund = refunded ? "결제한 금액을 모두 환불했습니다." : "환불은 확인한 뒤 진행해 드리겠습니다.";
  await notify([userId], {
    type: "ORDER",
    title: "미발송 주문 취소",
    content: `주문번호 ${orderNo}의 회원 중고 상품이 기한 안에 발송되지 않아 취소했습니다. ${refund}`,
    linkPath: `/my-page/orders/${orderId}`,
  });
  const restriction = restrictedUntil
    ? ` ${formatDate(restrictedUntil)}까지 새로 판매 등록할 수 없습니다.`
    : " 경고가 3회 쌓이면 30일 동안 새로 판매 등록할 수 없습니다.";
  await notify([sellerId], {
    type: "TRADE",
    title: "미발송 주문 취소",
    content: `주문번호 ${orderNo}의 상품을 기한 안에 발송하지 않아 주문이 취소되었습니다. 미발송 경고 ${warnings}회.${restriction}`,
    linkPath: "/my-shop",
  });
}
