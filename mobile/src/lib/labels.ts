export const productTypes = {
  NEW: '새 책',
  BUYBACK: '직매입 중고',
  MEMBER: '회원 중고',
};
export const grades = { BEST: '최상', GOOD: '상', FAIR: '중' };
export const sorts = {
  ACCURACY: '정확도순',
  SALES: '판매량순',
  RATING: '평점순',
  PRICE_ASC: '낮은 가격순',
  PRICE_DESC: '높은 가격순',
  PUBLISHED: '출간일순',
};
// 장바구니에 담았지만 살 수 없는 까닭
export const cartProblems = {
  NOT_ENOUGH_STOCK: '재고가 담은 수량보다 적습니다. 수량을 줄여 주세요.',
  SOLD_OUT: '품절된 상품입니다.',
  HELD: '다른 회원이 거래 중인 상품입니다.',
  SOLD: '판매 완료된 상품입니다.',
  STOPPED: '판매 중지된 상품입니다.',
};
export const orderStatuses = {
  READY: '결제완료',
  PREPARING: '상품준비',
  SHIPPED: '발송',
  SHIPPING: '배송중',
  DELIVERED: '배송완료',
  CONFIRMED: '구매확정',
  CANCELED: '주문 취소',
  RETURN_REQUESTED: '반품 요청',
  DISPUTED: '분쟁 중',
  REFUNDED: '환불 완료',
};
export const returnStatuses = {
  REQUESTED: '요청',
  APPROVED: '승인',
  REJECTED: '거절',
  COMPLETED: '완료',
};
export const pointReasons = {
  SIGNUP: '가입 축하',
  PURCHASE: '구매확정 적립',
  BUYBACK: '책 매입 대금',
  USE: '주문에 사용',
  RESTORE: '사용한 적립금 돌려받음',
  EXPIRE: '탈퇴로 소멸',
};
