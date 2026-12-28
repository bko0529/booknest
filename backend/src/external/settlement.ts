import { defineExternal } from "./external.ts";

// 정산 API (FR-ES-06). 지금은 모의 구현이며 실제 돈을 보내지 않는다.
export type PayoutRequest = {
  requestId: string;
  bankName: string;
  accountNumber: string;
  accountHolder: string;
  amount: number;
};

// 회원의 계좌로 돈을 보낸다. requestId가 같으면 여러 번 요청해도 한 번만 보낸다.
// 계좌번호가 0000으로 끝나면 API 연결 실패를 흉내 낸다.
export const sendPayout = defineExternal("정산", async (_signal, { accountNumber }: PayoutRequest): Promise<void> => {
  if (accountNumber.endsWith("0000")) throw new Error("모의 연결 실패");
});
