import { won } from "./book-card";

// 묶음 할인의 조건. 장바구니, 구매 화면, 판매자 페이지가 함께 쓴다.
export const BundleDiscountNote = ({ amount }: { amount: number }) => (
  <p className="break-keep">
    이 판매자의 책을 2권 이상 함께 사면 <strong>{won(amount)}을 할인</strong>합니다. 상품 금액이 할인 금액보다 클 때 적용합니다.
  </p>
);
