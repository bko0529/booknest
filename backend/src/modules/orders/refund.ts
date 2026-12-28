import { calculateShippingFee } from "../cart/shipping-fee.ts";

export type RefundItem = { price: number; quantity: number; pointUsed: number };
export type ReturnReason = "CHANGE_OF_MIND" | "DEFECT" | "WRONG_ITEM" | "GRADE_MISMATCH";
export type Refund = {
  itemsAmount: number; // 취소하거나 반품한 상품 금액
  shippingRefund: number; // 돌려줄 배송비
  shippingDeduction: number; // 뺄 배송비
  refundPoint: number; // 적립금으로 돌려줄 금액
  refundAmount: number; // 결제 수단으로 돌려줄 금액
  shippingFee: number; // 환불한 뒤 이 배송에서 받은 배송비
};

// 발송 전에 상품 하나를 취소할 때 돌려줄 금액 (FR-PO-09)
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
): Refund {
  const newFee = nextShippingFee(sellerId, remaining, shippingFee);
  const refund = splitRefund(item, {
    shippingRefund: Math.max(shippingFee - newFee, 0),
    shippingDeduction: Math.max(newFee - shippingFee, 0),
    refundable,
  });
  return { ...refund, shippingFee: shippingFee - refund.shippingRefund + refund.shippingDeduction };
}

const ROUND_TRIP_FEE = 5000;
const RETURN_FEE = 2500;

// 배송완료 뒤 상품 하나를 반품할 때 돌려줄 금액 (FR-PO-04, FR-PO-09)
//
// - 단순 변심이면 왕복 배송비에서 이미 받은 배송비를 뺀 금액을 뺀다.
// - 판매한 쪽의 잘못으로 한 배송의 상품이 모두 환불되면(allReturned) 처음 받은 배송비도 돌려준다.
export function calculateReturnRefund(
  item: RefundItem,
  { reason, allReturned, shippingFee, refundable }: {
    reason: ReturnReason;
    allReturned: boolean;
    shippingFee: number;
    refundable: number;
  },
): Refund {
  if (reason !== "CHANGE_OF_MIND") return calculateFaultRefund(item, { allReturned, shippingFee, refundable });
  const shippingDeduction = Math.max(ROUND_TRIP_FEE - shippingFee, 0);
  const refund = splitRefund(item, { shippingRefund: 0, shippingDeduction, refundable });
  // 돌아오는 배송비보다 많이 뺀 금액은 처음 배송비로 받은 것이다. 같은 배송에서 다시 빼지 않게 더해 둔다.
  return { ...refund, shippingFee: shippingFee + Math.max(refund.shippingDeduction - RETURN_FEE, 0) };
}

// 판매한 쪽의 잘못으로 환불할 때 돌려줄 금액. 회원 중고의 분쟁 환불도 이 금액이다 (FR-PO-09, FR-MK-10).
export function calculateFaultRefund(
  item: RefundItem,
  { allReturned, shippingFee, refundable }: { allReturned: boolean; shippingFee: number; refundable: number },
): Refund {
  const shippingRefund = allReturned ? shippingFee : 0;
  const refund = splitRefund(item, { shippingRefund, shippingDeduction: 0, refundable });
  return { ...refund, shippingFee: shippingFee - shippingRefund };
}

//   돌려줄 금액 = 상품 금액 + 돌려줄 배송비 - 뺄 배송비 = 적립금 + 결제 수단
function splitRefund(
  item: RefundItem,
  fee: { shippingRefund: number; shippingDeduction: number; refundable: number },
): Omit<Refund, "shippingFee"> {
  const { shippingRefund, refundable } = fee;
  const itemsAmount = item.price * item.quantity;
  // 뺄 배송비가 상품 금액보다 커도 회원에게 더 청구하지 않는다.
  const shippingDeduction = Math.min(fee.shippingDeduction, itemsAmount);
  const total = itemsAmount + shippingRefund - shippingDeduction;
  // 나눈 적립금을 뺀 나머지를 결제 수단으로 돌려준다. 모자라면 돌려줄 적립금이 줄어든다.
  const refundAmount = Math.min(Math.max(total - item.pointUsed, 0), refundable);
  return {
    itemsAmount,
    shippingRefund,
    shippingDeduction,
    refundPoint: total - refundAmount,
    refundAmount,
  };
}

function nextShippingFee(sellerId: number | null, remaining: RefundItem[], shippingFee: number): number {
  if (remaining.length === 0) return 0;
  // 회원 중고는 일부만 취소하면 배송비가 그대로이다.
  if (sellerId !== null) return shippingFee;
  return calculateShippingFee(null, remaining.map((item) => ({ ...item, shippingFee: null })));
}
