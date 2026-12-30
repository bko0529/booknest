import cron from "node-cron";
import { expireBuybackReplies } from "../modules/buybacks/buyback-inspections.service.ts";
import { updatePickups } from "../modules/buybacks/buyback-requests.service.ts";
import { updateDeliveries } from "../modules/deliveries/deliveries.service.ts";
import { expireReplies } from "../modules/disputes/disputes.repository.ts";
import { refundReturnedDisputes, settleExpiredReturns } from "../modules/disputes/disputes.service.ts";
import { deleteOldNotifications } from "../modules/notifications/notifications.repository.ts";
import { confirmDeliveredItems } from "../modules/orders/order-confirm.service.ts";
import { endRestrictions } from "../modules/orders/order-unshipped.repository.ts";
import { cancelUnshippedDeliveries } from "../modules/orders/order-unshipped.service.ts";
import { expireOrders } from "../modules/orders/orders.service.ts";
import { expireOffers } from "../modules/price-offers/price-offers.service.ts";
import { sendDueSettlements } from "../modules/settlements/settlements.service.ts";
import { deleteExpiredSessions } from "../modules/users/auth.repository.ts";
import { updateDormantUsers } from "../modules/users/dormant.service.ts";
import { deleteExpiredVerifications } from "../modules/users/identity.repository.ts";

// 예약 작업이 실패해도 서버는 계속 켜 둔다. 다음 시각에 다시 실행된다.
function run(name: string, work: () => Promise<unknown>) {
  return async () => {
    try {
      await work();
    } catch (error) {
      console.error(`예약 작업 실패: ${name}`, error);
    }
  };
}

export function startJobs(): void {
  // 1분마다: 10분 안에 결제하지 않은 주문의 재고, 중고 상품, 적립금 되돌리기 (FR-OR-08, FR-OR-09)
  cron.schedule("* * * * *", run("결제 대기 주문 만료", expireOrders));
  // 10분마다: 48시간 안에 답하지 않았거나 24시간 안에 사지 않은 가격 제안 만료 (FR-MK-17)
  cron.schedule("*/10 * * * *", run("가격 제안 만료", () => expireOffers()));
  // 1시간마다: 만료된 본인인증 결과와 그 안의 개인정보 삭제 (FR-ES-01)
  cron.schedule("0 * * * *", run("본인인증 결과 삭제", deleteExpiredVerifications));
  // 1시간마다: 보낸 상품의 배송 상태를 배송사에서 조회 (FR-ES-05)
  cron.schedule("0 * * * *", run("배송 상태 조회", updateDeliveries));
  // 1시간마다: 매입 신청한 책을 택배 기사가 가져갔는지 배송사에서 조회 (FR-BB-03)
  cron.schedule("0 * * * *", run("매입 수거 조회", updatePickups));
  // 1시간마다: 3일 안에 답하지 않은 변경 매입가를 반송으로 처리 (FR-BB-07)
  cron.schedule("0 * * * *", run("매입가 응답 만료", expireBuybackReplies));
  // 1시간마다: 발송 기한이 지난 회원 중고 주문을 취소하고 환불 (FR-MK-05)
  cron.schedule("0 * * * *", run("미발송 자동 취소", cancelUnshippedDeliveries));
  // 1시간마다: 배송완료 후 7일이 지난 상품을 구매확정하고 적립금 지급 (FR-PO-05, FR-PO-06)
  cron.schedule("0 * * * *", run("자동 구매확정", confirmDeliveredItems));
  // 1시간마다: 3일 안에 소명하지 않은 분쟁을 판정 대기로 변경 (FR-MK-09)
  cron.schedule("0 * * * *", run("분쟁 소명 만료", expireReplies));
  // 1시간마다: 돌려보낸 분쟁 상품이 도착했으면 환불 (FR-MK-10)
  cron.schedule("0 * * * *", run("분쟁 반송 확인", refundReturnedDisputes));
  // 1시간마다: 환불 결정 후 7일 안에 돌려보내지 않은 분쟁을 정산으로 처리 (FR-MK-10)
  cron.schedule("0 * * * *", run("분쟁 반송 만료", settleExpiredReturns));
  // 매일 새벽 4시: 만료된 로그인 세션 삭제 (FR-UM-03)
  cron.schedule("0 4 * * *", run("만료된 세션 삭제", deleteExpiredSessions), { timezone: "Asia/Seoul" });
  // 매일 새벽 4시: 제한 기간이 끝난 회원의 판매 제한 해제 (FR-MK-06)
  cron.schedule("0 4 * * *", run("판매 제한 해제", endRestrictions), { timezone: "Asia/Seoul" });
  // 매일 오전 10시: 정산 예정일이 된 판매 대금 송금 (FR-ES-06). 알림이 가므로 새벽에 하지 않는다.
  cron.schedule("0 10 * * *", run("정산 송금", sendDueSettlements), { timezone: "Asia/Seoul" });
  // 매일 오전 10시: 휴면 전환 30일 전 안내와 휴면 전환 (FR-UM-08). 알림이 가므로 새벽에 하지 않는다.
  cron.schedule("0 10 * * *", run("휴면 안내와 전환", updateDormantUsers), { timezone: "Asia/Seoul" });
  // 매일 새벽 4시: 저장한 지 90일이 지난 알림 삭제 (FR-UM-11)
  cron.schedule("0 4 * * *", run("오래된 알림 삭제", deleteOldNotifications), { timezone: "Asia/Seoul" });
}
