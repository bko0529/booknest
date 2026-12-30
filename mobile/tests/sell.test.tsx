import { Alert } from 'react-native';
import {
  answerAlert,
  answers,
  calls,
  lastCall,
  open,
  press,
  saveLogin,
  scan,
  text,
  type,
} from './helpers';

const isbn = '9788900000015';
const found = {
  isbn,
  title: '달빛 서점의 고양이',
  author: '한지우',
  publisher: '북네스트',
  publishedDate: '2025-03-10',
  listPrice: 20000,
  coverUrl: null,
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
const product = {
  id: 31,
  bookId: 7,
  title: found.title,
  coverUrl: null,
  listPrice: 20000,
  grade: 'GOOD',
  description: '깨끗합니다.',
  ownerNote: null,
  price: 9000,
  shippingFee: 3000,
  acceptsOffers: false,
  imageUrls: ['/api/images/a.jpg'],
  hiddenReason: null,
  createdAt: '2026-12-01T00:00:00.000Z',
  status: 'ON_SALE',
  questionCount: 0,
  waitingQuestionCount: 0,
  waitingOfferCount: 0,
};
const list = (name: string, items: unknown[]) => ({
  body: { [name]: items, total: items.length, page: 1, pageSize: 20 },
});

async function openMyPage(...menus: string[]) {
  await saveLogin();
  await open();
  await press('마이페이지');
  for (const menu of menus) await press(menu);
}
async function scanBook() {
  await press('바코드로 찾기');
  await scan(isbn);
}

beforeEach(() => {
  answers['/api/users/me'] = { body: { pointBalance: 0 } };
  answers['/api/book-lookups'] = { body: { books: [found] } };
  answers['/api/addresses'] = { body: { addresses: [address] } };
  answers['/api/users/me/settlement-account'] = { body: { account: null } };
  answers['/api/member-products'] = list('products', [product]);
  answers['/api/member-products/seller-status'] = {
    body: { hasAccount: true, restrictedUntil: null },
  };
  answers['/api/recent-trades'] = { body: { grades: [], newPrice: 18000 } };
  answers['/api/buyback-quotes'] = {
    body: {
      prices: { BEST: 6000, GOOD: 5000, FAIR: null },
      unavailable: null,
    },
  };
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

it('비회원도 책의 바코드를 찍어 검색한다', async () => {
  await open();
  await press('바코드로 찾기');
  await scan('8801234567893');
  expect(text()).toContain('책의 ISBN 바코드가 아닙니다.');
  expect(lastCall('/api/books')).toBeUndefined();

  await scan(isbn);
  expect(lastCall('/api/books')?.path).toContain(isbn);
});

it('바코드가 읽히지 않으면 ISBN을 직접 입력한다', async () => {
  await open();
  await press('바코드로 찾기');
  await type('ISBN 직접 입력', '1234');
  await press('이 ISBN으로 찾기');
  expect(text()).toContain('ISBN을 확인해 주세요.');
  await type('ISBN 직접 입력', '978-89-00-00001-5');
  await press('이 ISBN으로 찾기');
  expect(lastCall('/api/books')?.path).toContain(isbn);
});

it('가격을 비교하고 고른 책과 등급으로 매입을 신청한다', async () => {
  answers['/api/sell-comparisons'] = {
    body: {
      booknest: { unavailable: null, cash: 6000, point: 6600 },
      member: { averagePrice: 10000, count: 3, fee: 1000, amount: 9000 },
    },
  };
  await openMyPage('팔 때 가격 비교');
  await scanBook();
  await press('최상');
  expect(text()).toContain('6,600원');
  expect(text()).toContain('9,000원');

  await press('매입 신청하기');
  await press('신청 목록에 담기');
  // 10,000원이 안 되면 보내지 않는다.
  await press('적립금');
  await press('매입 신청하기');
  expect(text()).toContain('합계가 10,000원 이상이어야');
  expect(lastCall('/api/buyback-requests')).toBeUndefined();

  await scanBook();
  await press('상');
  await press('신청 목록에 담기');
  expect(text()).toContain('지금 목록대로면 12,100원입니다.');

  // 계좌로 받으려면 정산 계좌가 있어야 한다.
  await press('계좌 입금');
  await press('매입 신청하기');
  expect(text()).toContain('정산 계좌를 먼저 등록해 주세요.');

  // 그사이 매입가가 바뀌면 새 매입가를 보여준다.
  await press('적립금');
  answers['/api/buyback-requests'] = {
    status: 409,
    body: { code: 'PRICE_CHANGED', message: '매입가가 바뀌었습니다.' },
  };
  answers['/api/buyback-quotes'] = {
    body: {
      prices: { BEST: 7000, GOOD: 5000, FAIR: null },
      unavailable: null,
    },
  };
  await press('매입 신청하기');
  expect(text()).toContain('매입가가 바뀌었습니다.');
  expect(text()).toContain('12,000원');

  answers['/api/buyback-requests'] = { status: 201, body: { id: 3 } };
  await press('매입 신청하기');
  expect(lastCall('/api/buyback-requests')).toMatchObject({
    method: 'POST',
    token: 'Bearer app-token',
    body: {
      items: [
        { isbn, grade: 'BEST', price: 7000 },
        { isbn, grade: 'GOOD', price: 5000 },
      ],
      addressId: 5,
      payoutMethod: 'POINT',
    },
  });
  expect(lastCall('/api/buyback-requests/3')?.method).toBe('GET');
});

it('바뀐 매입가마다 팔지 반송받을지 골라 보낸다', async () => {
  const item = {
    title: '책',
    coverUrl: null,
    requestedGrade: 'BEST',
    expectedPrice: 6000,
    judgedGrade: 'GOOD',
    finalPrice: 5000,
    decision: 'PENDING',
  };
  const request = {
    id: 3,
    requestNo: 'B1',
    status: 'REPLY_WAIT',
    payoutMethod: 'CASH',
    createdAt: '2026-12-01T00:00:00.000Z',
    finalAmount: null,
  };
  answers['/api/buyback-requests'] = list('requests', [
    { ...request, firstTitle: '첫째 책', itemCount: 2, expectedAmount: 12000 },
  ]);
  answers['/api/buyback-requests/3'] = {
    body: {
      ...request,
      pickupNo: 'P1',
      pickupAddress: '(00101) 달빛로 1',
      returnFee: 0,
      replyDeadline: '2026-12-08T00:00:00.000Z',
      canReply: true,
      payoutAmount: null,
      payout: null,
      items: [
        { ...item, id: 11, title: '첫째 책' },
        { ...item, id: 12, title: '둘째 책', finalPrice: 4000 },
      ],
    },
  };
  answers['/api/buyback-requests/3/reply'] = { status: 204, body: null };
  await openMyPage('매입 신청 내역', '첫째 책');
  await press('선택한 내용 보내기');
  expect(text()).toContain('책마다 동의나 반송을 골라 주세요.');

  // 이름이 같은 단추는 마지막 책의 것을 누른다.
  await press('5,000원에 팔기');
  await press('반송 받기');
  expect(text()).toContain('계좌 입금 2,500원');
  await press('선택한 내용 보내기');
  expect(lastCall('/api/buyback-requests/3/reply')).toBeUndefined();
  await answerAlert('보내기');
  expect(lastCall('/api/buyback-requests/3/reply')?.body).toEqual({
    items: [
      { id: 11, accept: true },
      { id: 12, accept: false },
    ],
  });
});

it('사진과 함께 판매 등록한다', async () => {
  await openMyPage('내 상점', '판매 등록');
  await scanBook();
  expect(text()).toContain('새 책은 18,000원에 팔고 있습니다.');
  await press('판매 등록하기');
  expect(text()).toContain('등급을 선택해 주세요.');
  expect(text()).toContain('상품 사진을 1장 이상 올려 주세요.');

  await press('사진 고르기');
  await press('상');
  await type('상태 설명', '모서리가 조금 접혔습니다.');
  await type('배송비 (원)', '3000');
  await type('판매가 (원)', '20100');
  await press('판매 등록하기');
  expect(text()).toContain('판매가는 정가(20,000원)보다 높을 수 없습니다.');
  expect(calls.some(({ method }) => method === 'POST')).toBe(false);

  await type('판매가 (원)', '20000');
  await press('가격 제안 받기');
  await press('판매 등록하기');
  const sent = calls.find(({ method }) => method === 'POST');
  expect(sent).toMatchObject({
    path: '/api/member-products',
    token: 'Bearer app-token',
  });
  expect(sent?.body).toEqual(
    expect.arrayContaining([
      ['isbn', isbn],
      ['grade', 'GOOD'],
      ['price', '20000'],
      ['shippingFee', '3000'],
      ['acceptsOffers', 'true'],
      [
        'images',
        { uri: 'file:///photo.jpg', type: 'image/jpeg', name: 'photo.jpg' },
      ],
    ]),
  );
  // 저장하면 내 상점으로 돌아와 목록을 새로 받는다.
  expect(calls.at(-1)?.path).toBe('/api/member-products?page=1');
});

it('정산 계좌가 없거나 판매 제한 중이면 등록할 수 없다', async () => {
  answers['/api/member-products/seller-status'] = {
    body: { hasAccount: false, restrictedUntil: null },
  };
  await openMyPage('내 상점', '판매 등록');
  expect(text()).toContain('정산 계좌를 먼저 등록해 주세요.');
  await press('정산 계좌 등록하기');
  expect(lastCall('/api/users/me/settlement-account')).toBeDefined();
});

it('올린 사진을 남기고 상품을 수정하거나 삭제한다', async () => {
  answers['/api/member-products/31'] = { body: product };
  await openMyPage('내 상점', `${product.title} 수정`);
  await type('판매가 (원)', '8000');
  await press('수정하기');
  const sent = calls.find(({ method }) => method === 'PUT');
  expect(sent?.path).toBe('/api/member-products/31');
  expect(sent?.body).toEqual(
    expect.arrayContaining([
      ['price', '8000'],
      ['keepImageUrls', '/api/images/a.jpg'],
    ]),
  );

  await press(`${product.title} 삭제`);
  expect(lastCall('/api/member-products/31')?.method).not.toBe('DELETE');
  await answerAlert('삭제');
  expect(lastCall('/api/member-products/31')?.method).toBe('DELETE');
});

it('택배사와 송장번호를 넣어 발송 처리한다', async () => {
  answers['/api/carriers'] = { body: { carriers: ['한빛택배'] } };
  answers['/api/deliveries'] = list('deliveries', [
    {
      id: 8,
      orderNo: 'O1',
      orderedAt: '2026-12-01T00:00:00.000Z',
      recipient: '김수령',
      phone: '01012345678',
      zipcode: '00101',
      address: '달빛로 1',
      deliveryMessage: '문 앞',
      shipDeadline: '2026-12-04T00:00:00.000Z',
      items: [{ id: 41, title: '책', grade: 'GOOD', quantity: 1 }],
    },
  ]);
  answers['/api/deliveries/8/ship'] = { status: 204, body: null };
  await openMyPage('내 상점', '발송할 주문');
  expect(text()).toContain('요청사항: 문 앞');
  await press('주문번호 O1 발송 처리');
  expect(lastCall('/api/deliveries/8/ship')).toBeUndefined();

  await press('한빛택배');
  await type('송장번호', '1234567890');
  await press('주문번호 O1 발송 처리');
  expect(lastCall('/api/deliveries/8/ship')?.body).toEqual({
    carrier: '한빛택배',
    trackingNo: '1234567890',
    itemIds: [41],
  });
  expect(text()).toContain('발송 처리를 마쳤습니다.');
});

it('정산 상태별로 금액을 보여준다', async () => {
  const counts = { SCHEDULED: 1, DONE: 0, HOLD: 2 };
  const settlement = {
    id: 1,
    title: '책',
    coverUrl: null,
    grade: 'GOOD',
    saleAmount: 10000,
    orderNo: 'O1',
    status: 'SCHEDULED',
    amount: 12000,
    fee: 1000,
    shippingFee: 3000,
    scheduledDate: '2026-12-22',
    confirmedAt: '2026-12-21T00:00:00.000Z',
    settledAt: null,
  };
  answers['/api/settlements'] = {
    body: { ...list('settlements', [settlement]).body, counts },
  };
  await openMyPage('내 상점', '정산 내역');
  expect(text()).toContain('12,000원');
  expect(text()).toContain('2026. 12. 22 입금 예정');
  await press('정산 보류 2');
  expect(lastCall('/api/settlements')?.path).toContain('status=HOLD');
});

it('묶음 할인 금액을 정하고 해제한다', async () => {
  const path = '/api/users/me/bundle-discount';
  answers[path] = { body: { amount: null } };
  await openMyPage('내 상점', '묶음 할인');
  for (const wrong of ['400', '10100', '550']) {
    await type('할인 금액 (원)', wrong);
    await press('저장');
    expect(lastCall(path)?.method).toBe('GET');
  }
  await type('할인 금액 (원)', '500');
  answers[path] = { body: { amount: 500 } };
  await press('저장');
  expect(calls.find(({ method }) => method === 'PUT')?.body).toEqual({
    amount: 500,
  });
  expect(text()).toContain('지금 2권 이상 함께 사면 500원을 할인합니다.');
  await press('묶음 할인 해제');
  expect(calls.filter(({ method }) => method === 'PUT').at(-1)?.body).toEqual({
    amount: null,
  });
});
