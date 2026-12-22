import { defineExternal } from "./external.ts";

// 결제 API (FR-ES-04). 지금은 모의 구현이며 실제 돈이 오가지 않는다.
export type PaymentRequest = { paymentKey: string; orderNo: string; amount: number };
export type PaymentResult = { success: true; method: string } | { success: false };

const methods: Record<string, string> = { card: "신용카드", transfer: "계좌이체" };

// 결제창이 준 번호(paymentKey)로 결제를 끝낸다. 모의 결제창의 번호는 "mock-결제수단-주문번호" 모양이다.
// 결제 수단이 error면 API 연결 실패를 흉내 내고, 모르는 수단이거나 다른 주문의 번호면 결제를 거절한다.
export const confirmPayment = defineExternal(
  "결제",
  async (_signal, { paymentKey, orderNo }: PaymentRequest): Promise<PaymentResult> => {
    if (paymentKey === `mock-error-${orderNo}`) throw new Error("모의 연결 실패");
    const method = Object.keys(methods).find((name) => paymentKey === `mock-${name}-${orderNo}`);
    return method ? { success: true, method: methods[method]! } : { success: false };
  },
);

// 결제를 취소하고 돈을 돌려준다. 결제된 적이 없거나 이미 취소한 번호여도 오류가 아니다.
export const cancelPayment = defineExternal("결제 취소", async (_signal, _paymentKey: string): Promise<void> => {});

export type RefundRequest = { paymentKey: string; amount: number; requestId: string };

// 결제한 금액의 일부나 전부를 돌려준다. requestId가 같으면 여러 번 요청해도 한 번만 돌려준다.
export const refundPayment = defineExternal("환불", async (_signal, _request: RefundRequest): Promise<void> => {});
