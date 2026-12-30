import { Alert } from 'react-native';
import {
  answerAlert,
  answers,
  calls,
  lastCall,
  open,
  press,
  saveLogin,
  text,
  type,
} from './helpers';

const amounts = {
  itemsAmount: 9000,
  discountAmount: 0,
  shippingFee: 3000,
  payAmount: 12000,
};
const item = {
  id: 41,
  bookId: 7,
  productId: 31,
  title: '달빛 서점의 고양이',
  coverUrl: null,
  type: 'MEMBER',
  grade: 'GOOD',
  quantity: 1,
  price: 9000,
  status: 'DELIVERED',
  ownerNote: null,
  refundAmount: null,
  refundPoint: null,
  earnedPoint: 0,
  returnStatus: null,
  rejectReason: null,
  canConfirm: false,
  canReturn: false,
  canDispute: false,
  disputeId: null,
};
const orderWith = (changes: object) => ({
  body: {
    ...amounts,
    id: 12,
    orderNo: '20261201-000012',
    orderedAt: '2026-12-01T00:00:00.000Z',
    pointUsed: 0,
    paymentMethod: '카드',
    recipient: '김수령',
    phone: '01012345678',
    zipcode: '00101',
    address: '달빛로 1',
    deliveryMessage: null,
    groups: [
      {
        sellerId: 1,
        sellerNickname: '책방주인',
        shippingFee: 3000,
        discountAmount: 0,
        carrier: null,
        trackingNo: null,
        sellerRating: null,
        canRateSeller: false,
        items: [{ ...item, ...changes }],
      },
    ],
  },
});
const refund = {
  itemsAmount: 18000,
  discountDeduction: 0,
  shippingRefund: 0,
  shippingDeduction: 0,
  refundPoint: 0,
  refundAmount: 18000,
};
const dispute = {
  id: 5,
  role: 'BUYER',
  status: 'REPLY_WAIT',
  reason: 'GRADE_MISMATCH',
  openedAt: '2026-12-02T00:00:00.000Z',
  title: item.title,
  grade: 'GOOD',
  amount: 9000,
  orderNo: '20261201-000012',
  orderId: 12,
  detail: '낙서가 많습니다.',
  imageUrls: ['/api/dispute-images/a.jpg'],
  reply: null,
  replyImageUrls: [],
  replyDeadline: '2026-12-05T00:00:00.000Z',
  returnDeadline: null,
  returnCarrier: null,
  returnTrackingNo: null,
  closedAt: null,
  refundAmount: null,
  refundPoint: null,
  canReply: false,
  canSendBack: false,
};
const review = {
  id: 9,
  nickname: '책읽는이',
  rating: 4,
  content: '잘 읽었습니다.',
  imageUrls: ['/api/review-images/a.jpg'],
  createdAt: '2026-12-01T00:00:00.000Z',
};

const notice = (linkPath: string) => ({
  body: {
    notifications: [
      {
        id: 1,
        title: '새 소식',
        content: '내용',
        linkPath,
        read: true,
        createdAt: '2026-12-01T00:00:00.000Z',
      },
    ],
    unreadCount: 0,
    total: 1,
    page: 1,
    pageSize: 20,
  },
});

// 알림을 눌러 화면을 연다.
async function openPath(linkPath: string) {
  answers['/api/notifications'] = notice(linkPath);
  await saveLogin();
  await open();
  await press('마이페이지');
  await press('알림함');
  await press('새 소식');
}

beforeEach(() => {
  answers['/api/users/me'] = { body: { pointBalance: 0 } };
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

it('사유에 맞는 환불 금액을 보고 반품을 요청한다', async () => {
  answers['/api/orders/12'] = orderWith({ type: 'NEW', canReturn: true });
  answers['/api/order-items/41/return-preview'] = {
    body: {
      orderId: 12,
      title: item.title,
      type: 'NEW',
      quantity: 2,
      changeOfMind: {
        ...refund,
        shippingDeduction: 5000,
        refundAmount: 13000,
      },
      sellerFault: refund,
    },
  };
  answers['/api/order-items/41/return-requests'] = {
    status: 201,
    body: { id: 1 },
  };
  await openPath('/my-page/orders/12');
  await press(`${item.title} 반품 요청`);
  expect(text()).toContain('수량 전체를 함께 반품합니다');
  // 새 책에는 등급이 없다.
  expect(text()).not.toContain('등급 불일치');

  await press('단순 변심');
  expect(text()).toContain('13,000원');
  await press('상품 불량');
  expect(text()).toContain('18,000원');

  await type('상세 사유', '찢어져 있습니다.');
  await press('반품 요청하기');
  expect(text()).toContain('사진을 올려 주세요.');
  expect(lastCall('/api/order-items/41/return-requests')).toBeUndefined();

  await press('사진 고르기');
  await press('반품 요청하기');
  const sent = lastCall('/api/order-items/41/return-requests');
  expect(sent?.token).toBe('Bearer app-token');
  expect(sent?.body).toEqual(
    expect.arrayContaining([
      ['reason', 'DEFECT'],
      ['detail', '찢어져 있습니다.'],
      ['images', expect.objectContaining({ type: 'image/jpeg' })],
    ]),
  );
  // 주문 상세로 돌아와 새 상태를 다시 받는다.
  expect(calls.at(-1)?.path).toBe('/api/orders/12');
});

it('미수령은 사진 없이 신고하고 분쟁 화면으로 간다', async () => {
  answers['/api/orders/12'] = orderWith({ canDispute: true });
  answers['/api/order-items/41/dispute-preview'] = {
    body: {
      orderId: 12,
      title: item.title,
      reasons: ['GRADE_MISMATCH', 'WRONG_BOOK', 'NOT_RECEIVED'],
    },
  };
  answers['/api/order-items/41/disputes'] = { status: 201, body: { id: 5 } };
  answers['/api/disputes/5'] = { body: dispute };
  await openPath('/my-page/orders/12');
  await press(`${item.title} 분쟁 신고`);
  await press('등급 불일치');
  await type('상세 내용', '아직 못 받았습니다.');
  await press('분쟁 신고하기');
  expect(text()).toContain('사진을 올려 주세요.');

  await press('미수령');
  expect(text()).not.toContain('사진을 올려 주세요.');
  await press('분쟁 신고하기');
  expect(lastCall('/api/order-items/41/disputes')?.body).toEqual([
    ['reason', 'NOT_RECEIVED'],
    ['detail', '아직 못 받았습니다.'],
  ]);
  expect(text()).toContain('소명 대기');
  expect(text()).toContain('판매 회원의 소명을 기다리고 있습니다.');
});

it('판매 회원은 확인한 뒤 소명을 한 번 등록한다', async () => {
  answers['/api/disputes/5'] = {
    body: { ...dispute, role: 'SELLER', orderId: null, canReply: true },
  };
  answers['/api/disputes/5/reply'] = { status: 204, body: null };
  await openPath('/disputes/5');
  expect(text()).toContain('낙서가 많습니다.');
  await press('소명 등록하기');
  expect(text()).toContain('소명 내용을 입력해 주세요.');

  await type('소명 내용', '설명에 적었습니다.');
  await press('소명 등록하기');
  expect(lastCall('/api/disputes/5/reply')).toBeUndefined();

  answers['/api/disputes/5'] = {
    body: {
      ...dispute,
      role: 'SELLER',
      status: 'JUDGE_WAIT',
      reply: '설명에 적었습니다.',
    },
  };
  await answerAlert('등록');
  expect(lastCall('/api/disputes/5/reply')?.body).toEqual([
    ['reply', '설명에 적었습니다.'],
  ]);
  expect(text()).toContain('판정 대기');
  expect(text()).not.toContain('소명 등록하기');
});

it('환불이 결정되면 돌려보낸 택배의 송장번호를 입력한다', async () => {
  answers['/api/disputes/5'] = {
    body: {
      ...dispute,
      status: 'RETURN_WAIT',
      returnDeadline: '2026-12-12T00:00:00.000Z',
      canSendBack: true,
    },
  };
  answers['/api/carriers'] = { body: { carriers: ['북네스트택배'] } };
  answers['/api/disputes/5/return-shipment'] = { status: 204, body: null };
  await openPath('/disputes/5');
  expect(text()).toContain('반송 기한');
  await type('송장번호', '12');
  await press('송장번호 입력하기');
  expect(text()).toContain('택배사를 선택해 주세요.');
  expect(text()).toContain('숫자 10~14자리');

  await press('북네스트택배');
  await type('송장번호', '1234567890');
  await press('송장번호 입력하기');
  await answerAlert('맞아요');
  expect(lastCall('/api/disputes/5/return-shipment')?.body).toEqual({
    carrier: '북네스트택배',
    trackingNo: '1234567890',
  });
});

it('구매확정한 도서에 리뷰를 쓰고 고치고 지운다', async () => {
  const mine = '/api/books/7/reviews/mine';
  answers['/api/books/7'] = {
    body: {
      id: 7,
      title: item.title,
      author: '한지우',
      publisher: '북네스트',
      publishedDate: '2025-03-10',
      isbn: '9788900000015',
      coverUrl: null,
      listPrice: 15000,
      description: null,
      toc: null,
      ratingAvg: 0,
      reviewCount: 0,
      newProduct: null,
      buybackProducts: [],
      memberProducts: [],
    },
  };
  answers['/api/books/7/reviews'] = {
    body: { reviews: [], total: 0, page: 1, pageSize: 10 },
  };
  answers[mine] = { body: { status: 'WRITABLE', review: null } };
  await openPath('/books/7');
  await press('리뷰 등록하기');
  expect(text()).toContain('평점을 선택해 주세요.');
  expect(text()).toContain('리뷰 내용을 입력해 주세요.');

  await press('4점');
  await type('내용', review.content);
  await press('사진 고르기');
  answers[mine] = { body: { status: 'WRITTEN', review } };
  await press('리뷰 등록하기');
  const posted = calls.find(
    ({ method, path }) => method === 'POST' && path === '/api/books/7/reviews',
  );
  expect(posted?.body).toEqual(
    expect.arrayContaining([
      ['rating', '4'],
      ['content', review.content],
      ['images', expect.objectContaining({ type: 'image/jpeg' })],
    ]),
  );
  expect(text()).toContain('4점을 주었습니다.');

  // 남긴 사진의 주소를 함께 보낸다.
  answers['/api/reviews/9'] = { status: 204, body: null };
  await press('내 리뷰 수정');
  await press('5점');
  await press('리뷰 수정하기');
  expect(lastCall('/api/reviews/9')).toMatchObject({
    method: 'PUT',
    body: [
      ['rating', '5'],
      ['content', review.content],
      ['keepImageUrls', '/api/review-images/a.jpg'],
    ],
  });

  await press('내 리뷰 삭제');
  answers[mine] = { body: { status: 'WRITABLE', review: null } };
  await answerAlert('삭제');
  expect(lastCall('/api/reviews/9')?.method).toBe('DELETE');
  expect(text()).toContain('리뷰 쓰기');
});
