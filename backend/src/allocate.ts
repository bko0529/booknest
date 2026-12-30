// 적립금이나 할인 금액을 상품 금액의 비율로 나눈다. 1원 미만은 버리고, 남은 금액은 금액이 가장 큰 상품에 더한다.
// 상품 하나만 취소해도 돌려줄 금액을 알 수 있다.
export function allocate(amount: number, itemAmounts: number[]): number[] {
  const total = itemAmounts.reduce((sum, one) => sum + one, 0);
  // 곱한 값이 매우 커질 수 있어 BigInt로 계산한다.
  const shares = itemAmounts.map((one) => Number((BigInt(amount) * BigInt(one)) / BigInt(total)));
  const rest = amount - shares.reduce((sum, share) => sum + share, 0);
  shares[itemAmounts.indexOf(Math.max(...itemAmounts))]! += rest;
  return shares;
}
