export const productTypes = {
  NEW: '새 책',
  BUYBACK: '직매입 중고',
  MEMBER: '회원 중고',
};
export const grades = { BEST: '최상', GOOD: '상', FAIR: '중' };
// 북네스트가 책을 사들일 때의 등급 기준 (FR-BB-01)
export const gradeGuides = {
  BEST: '사용감이 거의 없음',
  GOOD: '약간의 사용감이 있고 필기가 없음',
  FAIR: '필기나 변색이 일부 있음',
};
export const judgedGrades = { ...grades, REJECT: '매입 불가' };
export const offerStatuses = {
  WAITING: '답변 대기',
  ACCEPTED: '수락 (구매 대기)',
  REJECTED: '거절',
  EXPIRED: '만료',
  USED: '구매 완료',
};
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
export const returnReasons = {
  CHANGE_OF_MIND: '단순 변심',
  DEFECT: '상품 불량',
  WRONG_ITEM: '오배송',
  GRADE_MISMATCH: '등급 불일치',
};
export const disputeReasons = {
  GRADE_MISMATCH: '등급 불일치',
  WRONG_BOOK: '다른 도서 도착',
  NOT_RECEIVED: '미수령',
};
export const disputeStatuses = {
  REPLY_WAIT: '소명 대기',
  JUDGE_WAIT: '판정 대기',
  RETURN_WAIT: '반송 대기',
  CLOSED_REFUND: '환불로 종료',
  CLOSED_SETTLE: '정산으로 종료',
};
export const pointReasons = {
  SIGNUP: '가입 축하',
  PURCHASE: '구매확정 적립',
  BUYBACK: '책 매입 대금',
  USE: '주문에 사용',
  RESTORE: '사용한 적립금 돌려받음',
  EXPIRE: '탈퇴로 소멸',
};
export const buybackStatuses = {
  PICKUP_WAIT: '수거 대기',
  PICKED_UP: '수거 완료',
  INSPECTING: '검수 중',
  REPLY_WAIT: '회원 확인 대기',
  CONFIRMED: '매입 확정',
  COMPLETED: '정산 완료',
  RETURNED: '반송',
  CANCELED: '취소',
};
export const payoutMethods = { CASH: '계좌 입금', POINT: '적립금' };
// 판매 회원에게 보여주는 상품 상태
export const tradeStatuses = {
  ON_SALE: '판매 중',
  HIDDEN: '숨김',
  HELD: '결제 대기',
  READY: '발송 대기',
  SHIPPING: '배송중',
  DELIVERED: '배송완료',
  CONFIRMED: '거래 완료',
  DISPUTED: '분쟁 중',
  CANCELED: '거래 취소',
};
export const settlementStatuses = {
  SCHEDULED: '정산 예정',
  DONE: '정산 완료',
  HOLD: '정산 보류',
};
export const reportReasons = {
  NOT_BOOK: '책이 아닌 상품',
  FALSE_INFO: '거짓 정보',
  INAPPROPRIATE: '부적절한 사진이나 글',
  ETC: '기타',
};
export const supportCategories = {
  ORDER: '주문·배송',
  RETURN: '취소·반품',
  BUYBACK: '중고 매입',
  MEMBER_TRADE: '회원 간 거래',
  ACCOUNT: '계정',
  ETC: '기타',
};
export const inquiryStatuses = { WAITING: '답변 대기', ANSWERED: '답변 완료' };
export const readingStatuses = { READING: '읽는 중', DONE: '다 읽음' };
