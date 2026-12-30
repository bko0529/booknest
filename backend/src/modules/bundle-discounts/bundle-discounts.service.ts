import { findBundleDiscount, updateBundleDiscount } from "./bundle-discounts.repository.ts";

export const getBundleDiscount = (userId: number): Promise<number | null> => findBundleDiscount(userId);

// 이미 주문한 상품의 할인은 바뀌지 않는다. 주문할 때의 할인 금액을 배송과 주문 상품에 저장해 둔다.
export const saveBundleDiscount = (userId: number, amount: number | null): Promise<void> =>
  updateBundleDiscount(userId, amount);
