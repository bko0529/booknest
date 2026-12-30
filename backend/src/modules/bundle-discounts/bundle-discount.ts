import { sumAmount } from "../cart/shipping-fee.ts";

const MIN_ITEMS = 2;

// 같은 판매 회원의 상품을 함께 살 때 뺄 금액 (FR-MK-19). amount는 판매 회원이 정한 금액이고, 정하지 않았으면 null이다.
// 할인 금액이 상품 금액 이상이면 할인하지 않는다.
export function calculateBundleDiscount(amount: number | null, items: { price: number; quantity: number }[]): number {
  return amount !== null && items.length >= MIN_ITEMS && amount < sumAmount(items) ? amount : 0;
}
