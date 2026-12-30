import { Alert } from 'react-native';
import {
  type Answer,
  answers,
  calls,
  lastCall,
  open,
  press,
  run,
  saveLogin,
  text,
  type,
} from './helpers';

const cartItem = {
  productId: 31,
  bookId: 7,
  title: '달빛 서점의 고양이',
  coverUrl: null,
  type: 'NEW',
  grade: null,
  price: 13500,
  offered: false,
  priceWhenAdded: 13500,
  quantity: 1,
  status: 'AVAILABLE',
  selected: true,
};
const group = {
  sellerId: null,
  sellerNickname: null,
  itemsAmount: 13500,
  bundleDiscount: null,
  discountAmount: 0,
  shippingFee: 2500,
};
const soldItem = {
  ...cartItem,
  productId: 32,
  title: '팔린 책',
  type: 'MEMBER',
  grade: 'GOOD',
  status: 'SOLD',
  selected: false,
};
const cart = {
  groups: [{ ...group, items: [cartItem, soldItem] }],
  itemsAmount: 13500,
  discountAmount: 0,
  shippingFee: 2500,
  totalAmount: 16000,
};
const preview = {
  groups: [{ ...group, items: [cartItem] }],
  itemsAmount: 13500,
  discountAmount: 0,
  shippingFee: 2500,
  pointUsed: 0,
  payAmount: 16000,
  pointBalance: 3000,
};
const address = {
  id: 5,
  recipient: '김수령',
  phone: '01012345678',
  zipcode: '00101',
  address: '달빛로 1',
  addressDetail: '101호',
  isDefault: true,
};
const order = {
  id: 9,
  orderNo: '20261230-AB',
  status: 'PENDING',
  payAmount: 16000,
};
const orderedItem = {
  id: 61,
  productId: 31,
  bookId: 7,
  title: '달빛 서점의 고양이',
  coverUrl: null,
  type: 'NEW',
  grade: null,
  price: 13500,
  quantity: 1,
  status: 'READY',
  ownerNote: null,
  refundAmount: null,
  refundPoint: null,
  canReturn: false,
  canConfirm: false,
  canDispute: false,
  disputeId: null,
  earnedPoint: 0,
  returnStatus: null,
  rejectReason: null,
};
const orderDetail = (item: object = {}, changes: object = {}) => ({
  id: 9,
  orderNo: '20261230-AB',
  orderedAt: '2026-12-30T01:00:00.000Z',
  payAmount: 16000,
  itemsAmount: 13500,
  discountAmount: 0,
  shippingFee: 2500,
  pointUsed: 0,
  paymentMethod: '신용카드',
  recipient: '김수령',
  phone: '01012345678',
  zipcode: '00101',
  address: '달빛로 1 101호',
  deliveryMessage: null,
  groups: [
    {
      ...group,
      carrier: null,
      trackingNo: null,
      sellerRating: null,
      canRateSeller: false,
      items: [{ ...orderedItem, ...item }],
      ...changes,
    },
  ],
});
const page = { total: 1, page: 1, pageSize: 20 };
const ok: Answer = { status: 204, body: null };
const failed = (code: string, message: string): Answer => ({
  status: 409,
  body: { code, message },
});

beforeEach(async () => {
  Object.assign(answers, {
    '/api/cart-items': { body: cart },
    '/api/order-previews': { body: preview },
    '/api/addresses': { body: { addresses: [address] } },
    '/api/orders': { body: order },
    '/api/orders/9/pay': { body: { ...order, status: 'PAID' } },
    '/api/orders/9/cancel-payment': ok,
    '/api/orders/9': { body: orderDetail() },
    '/api/notifications/unread-count': { body: { unreadCount: 2 } },
  });
  await saveLogin();
  await open();
});
const openCheckout = async () => {
  await press('장바구니');
  await press('선택 상품 구매');
};
const openOrder = async () => {
  answers['/api/orders'] = {
    body: { ...page, orders: [{ ...orderDetail(), items: [orderedItem] }] },
  };
  await press('마이페이지');
  await press('주문 내역');
  await press('주문 상세 보기');
};

test('장바구니에서 고른 상품만 서버에 물어 금액을 보여준다', async () => {
  await press('장바구니');
  expect(text()).toContain('판매 완료된 상품입니다.');
  expect(text()).toContain('16,000원');
  await press('달빛 서점의 고양이 선택');
  expect(lastCall('/api/cart-items')?.path).toBe('/api/cart-items?selected=');
  await press('전체 선택 (0/1)');
  expect(lastCall('/api/cart-items')?.path).toBe('/api/cart-items?selected=31');
});

test('장바구니에서 수량을 바꾸거나 상품을 지운다', async () => {
  answers['/api/cart-items/31'] = failed('OUT_OF_STOCK', '재고가 부족합니다.');
  answers['/api/cart-items/32'] = ok;
  await press('장바구니');
  await type('달빛 서점의 고양이 수량', '9');
  await press('수량 변경');
  expect(lastCall('/api/cart-items/31')).toMatchObject({
    method: 'PATCH',
    body: { quantity: 9 },
  });
  expect(text()).toContain('재고가 부족합니다.');
  await press('팔린 책 삭제');
  expect(lastCall('/api/cart-items/32')?.method).toBe('DELETE');
});

test('배송지를 정하고 결제하면 주문 완료 화면이 나온다', async () => {
  await openCheckout();
  expect(lastCall('/api/order-previews')?.path).toBe(
    '/api/order-previews?items=31%3A1&point=0',
  );
  expect(text()).toContain('(00101) 달빛로 1 101호');
  await press('16,000원 결제하기');
  expect(lastCall('/api/orders')?.body).toEqual({
    addressId: 5,
    recipient: '김수령',
    phone: '010-1234-5678',
    deliveryMessage: '',
    items: [{ productId: 31, quantity: 1 }],
    point: 0,
  });
  expect(text()).toContain('테스트 결제');
  await press('결제하기');
  expect(lastCall('/api/orders/9/pay')?.body).toEqual({
    paymentKey: 'mock-card-20261230-AB',
  });
  expect(text()).toContain('주문이 완료되었습니다');
  expect(text()).toContain('신용카드');
});

test('결제 결과를 모르면 창을 두고, 취소하면 구매 화면에서 알린다', async () => {
  delete answers['/api/orders/9/pay'];
  await openCheckout();
  await press('16,000원 결제하기');
  await press('결제하기');
  expect(text()).toContain('서버에 연결하지 못했습니다.');
  expect(text()).toContain('테스트 결제');
  await press('취소');
  expect(lastCall('/api/orders/9/cancel-payment')).toBeDefined();
  expect(text()).not.toContain('테스트 결제');
  expect(text()).toContain('결제를 취소했습니다.');
});

test('쓸 수 없는 적립금은 적용하지 않고 까닭을 보여준다', async () => {
  await openCheckout();
  answers['/api/order-previews'] = failed(
    'INVALID_POINT',
    '적립금은 1,000원 이상부터 쓸 수 있습니다.',
  );
  await type('사용할 적립금 (보유 3,000원)', '9 00');
  await press('적립금 적용');
  expect(lastCall('/api/order-previews')?.path).toContain('point=900');
  expect(text()).toContain('적립금은 1,000원 이상부터 쓸 수 있습니다.');
  await press('16,000원 결제하기');
  expect(lastCall('/api/orders')?.body.point).toBe(0);
});

test('배송지가 없으면 주소를 찾아 등록하고 바로 고른다', async () => {
  answers['/api/addresses'] = { body: { addresses: [] } };
  answers['/api/address-lookups'] = {
    body: { results: [{ zipcode: '00101', address: '달빛로 1' }] },
  };
  await openCheckout();
  await press('16,000원 결제하기');
  expect(text()).toContain('배송지를 선택해 주세요.');
  expect(lastCall('/api/orders')).toBeUndefined();

  await press('배송지 등록');
  await press('등록');
  expect(text()).toContain('수령인 이름을 입력해 주세요.');
  await type('받는 사람 이름', '김수령');
  await type('받는 사람 연락처', '010-1234-5678');
  await type('주소 찾기', '달빛로');
  await press('주소 찾기');
  await press('(00101) 달빛로 1');
  await type('상세 주소', '101호');
  answers['/api/addresses'] = { body: { id: 5, addresses: [address] } };
  await press('등록');
  expect(
    calls.find(call => call.path === '/api/addresses' && call.body)?.body,
  ).toEqual({
    recipient: '김수령',
    phone: '010-1234-5678',
    zipcode: '00101',
    address: '달빛로 1',
    addressDetail: '101호',
    isDefault: true,
  });
  await press('16,000원 결제하기');
  expect(lastCall('/api/orders')?.body.addressId).toBe(5);
});

test('주문 상세에서 환불 금액을 보고 구매를 취소한다', async () => {
  answers['/api/order-items/61/cancel-preview'] = {
    body: {
      title: '달빛 서점의 고양이',
      quantity: 1,
      itemsAmount: 13500,
      discountDeduction: 0,
      shippingRefund: 2500,
      shippingDeduction: 0,
      refundPoint: 0,
      refundAmount: 16000,
    },
  };
  answers['/api/order-items/61/cancel'] = ok;
  await openOrder();
  await press('달빛 서점의 고양이 구매 취소');
  expect(text()).toContain('+2,500원');
  answers['/api/orders/9'] = {
    body: orderDetail({
      status: 'CANCELED',
      refundAmount: 16000,
      refundPoint: 0,
    }),
  };
  await press('구매 취소하기');
  expect(lastCall('/api/order-items/61/cancel')?.method).toBe('POST');
  expect(text()).toContain('환불 16,000원');
});

test('구매확정은 한 번 더 묻고, 판매자 평점을 남긴다', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  answers['/api/orders/9'] = {
    body: orderDetail(
      { status: 'DELIVERED', type: 'MEMBER', grade: 'GOOD', canConfirm: true },
      { sellerId: 4, sellerNickname: '책방주인', canRateSeller: true },
    ),
  };
  answers['/api/order-items/61/confirm'] = ok;
  answers['/api/orders/9/seller-ratings'] = ok;
  await openOrder();
  await press('구매확정');
  expect(lastCall('/api/order-items/61/confirm')).toBeUndefined();
  await run(() => alert.mock.calls[0][2]?.[1].onPress?.());
  await press('판매자 평점 남기기');
  expect(lastCall('/api/order-items/61/confirm')).toBeDefined();
  expect(text()).toContain('평점을 선택해 주세요.');
  await press('5점');
  await press('판매자 평점 남기기');
  expect(lastCall('/api/orders/9/seller-ratings')?.body).toEqual({
    sellerId: 4,
    rating: 5,
  });
});

test('알림을 누르면 읽음으로 바꾸고 관련 화면으로 간다', async () => {
  const notice = {
    id: 1,
    title: '배송 출발',
    content: '책이 출발했습니다.',
    linkPath: '/my-page/orders/9',
    read: false,
    createdAt: '2026-12-30T01:00:00.000Z',
  };
  const other = {
    ...notice,
    id: 2,
    title: '새 소식',
    // 이 앱을 만든 뒤에 웹에만 생긴 화면
    linkPath: '/events/3',
  };
  const paid = {
    ...notice,
    id: 3,
    title: '정산 완료',
    linkPath: '/my-shop/settlements?status=DONE',
  };
  answers['/api/notifications'] = {
    body: { ...page, total: 3, notifications: [notice, other, paid] },
  };
  answers['/api/notifications/1'] = ok;
  answers['/api/notifications/2'] = ok;
  answers['/api/notifications/3'] = ok;
  await press('마이페이지');
  await press('알림함 (읽지 않음 2)');
  await press('새 소식');
  expect(text()).toContain('자세한 내용은 북네스트 웹에서 볼 수 있습니다.');
  await press('정산 완료');
  expect(lastCall('/api/settlements')?.path).toContain('status=DONE');
  await press('배송 출발');
  expect(lastCall('/api/notifications/1')?.method).toBe('PATCH');
  expect(text()).toContain('주문번호');
});

test('모든 알림을 한 번에 읽음으로 바꾼다', async () => {
  const notice = {
    id: 1,
    title: '안내',
    content: '내용',
    linkPath: null,
    read: false,
    createdAt: '2026-12-30T01:00:00.000Z',
  };
  answers['/api/notifications'] = {
    body: { ...page, notifications: [notice] },
  };
  await press('마이페이지');
  await press('알림함 (읽지 않음 2)');
  expect(text()).toContain('새 알림');
  answers['/api/notifications'] = {
    body: { ...page, notifications: [{ ...notice, read: true }] },
  };
  await press('모두 읽음으로 바꾸기');
  expect(
    calls.some(
      call => call.path === '/api/notifications' && call.method === 'PATCH',
    ),
  ).toBe(true);
  expect(text()).not.toContain('새 알림');
});
