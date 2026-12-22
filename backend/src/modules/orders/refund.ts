import { calculateShippingFee } from "../cart/shipping-fee.ts";

export type RefundItem = { price: number; quantity: number; pointUsed: number };
export type CancelRefund = {
  itemsAmount: number; // 취소한 상품 금액
  shippingRefund: number; // 돌려줄 배송비
  shippingDeduction: number; // 뺄 배송비
  refundPoint: number; // 적립금으로 돌려줄 금액
  refundAmount: number; // 결제 수단으로 돌려줄 금액
  shippingFee: number; // 취소한 뒤 이 배송에서 받은 배송비
};

// 발송 전에 상품 하나를 취소할 때 돌려줄 금액 (FR-PO-09)
//
//   돌려줄 금액 = 상품 금액 + 돌려줄 배송비 - 뺄 배송비 = 적립금 + 결제 수단
//
// - remaining: 같은 배송에 남는 상품
// - shippingFee: 이 배송에서 지금까지 실제로 받은 배송비
// - refundable: 결제 금액에서 이미 환불한 금액을 뺀 것. 결제 수단으로는 이보다 많이 돌려줄 수 없다.
export function calculateCancelRefund(
  item: RefundItem,
  { sellerId, remaining, shippingFee, refundable }: {
    sellerId: number | null;
    remaining: RefundItem[];
    shippingFee: number;
    refundable: number;
  },
): CancelRefund {
  const itemsAmount = item.price * item.quantity;
  const newFee = nextShippingFee(sellerId, remaining, shippingFee);
  const shippingRefund = Math.max(shippingFee - newFee, 0);
  // 뺄 배송비가 상품 금액보다 커도 회원에게 더 청구하지 않는다.
  const shippingDeduction = Math.min(Math.max(newFee - shippingFee, 0), itemsAmount);
  const total = itemsAmount + shippingRefund - shippingDeduction;
  // 나눈 적립금을 뺀 나머지를 결제 수단으로 돌려준다. 모자라면 돌려줄 적립금이 줄어든다.
  const refundAmount = Math.min(Math.max(total - item.pointUsed, 0), refundable);
  return {
    itemsAmount,
    shippingRefund,
    shippingDeduction,
    refundPoint: total - refundAmount,
    refundAmount,
    shippingFee: shippingFee - shippingRefund + shippingDeduction,
  };
}

function nextShippingFee(sellerId: number | null, remaining: RefundItem[], shippingFee: number): number {
  if (remaining.length === 0) return 0;
  // 회원 중고는 일부만 취소하면 배송비가 그대로이다.
  if (sellerId !== null) return shippingFee;
  return calculateShippingFee(null, remaining.map((item) => ({ ...item, shippingFee: null })));
}
