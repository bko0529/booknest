import type { RequestSummary } from "./buyback-requests.repository.ts";

const RETURN_FEE = 2_500;
const POINT_PERCENT = 110;

// 반송하는 책이 있으면 매입 금액에서 배송비를 한 번 뺀다. 매입 금액이 모자라면 0원까지만 뺀다 (FR-BB-07).
export const calculateReturnFee = (amount: number, hasReturn: boolean) => (hasReturn ? Math.min(RETURN_FEE, amount) : 0);

// 회원에게 줄 금액 (FR-BB-08). 적립금은 반송 배송비를 뺀 금액의 110%이고 1원 미만은 버린다.
export function calculatePayout(method: RequestSummary["payoutMethod"], amount: number, returnFee: number): number {
  const net = amount - returnFee;
  return method === "POINT" ? Math.floor((net * POINT_PERCENT) / 100) : net;
}

// 매입이 확정되기 전에는 null
export const payoutAmount = (request: Pick<RequestSummary, "payoutMethod" | "finalAmount"> & { returnFee: number }) =>
  request.finalAmount === null ? null : calculatePayout(request.payoutMethod, request.finalAmount, request.returnFee);
