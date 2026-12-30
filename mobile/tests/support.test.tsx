import { Alert } from 'react-native';
import { launchImageLibrary } from 'react-native-image-picker';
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

const list = (name: string, items: unknown[], more: object = {}) => ({
  body: { [name]: items, total: items.length, page: 1, pageSize: 20, ...more },
});
const createdAt = '2026-12-22T03:00:00.000Z';

beforeEach(() => {
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

// ---------- 고객센터 (FR-CS-01 ~ FR-CS-03) ----------

const inquiry = {
  id: 5,
  category: 'ORDER',
  title: '언제 오나요?',
  content: '배송이 궁금합니다.',
  status: 'WAITING',
  createdAt,
  imageUrls: ['/api/inquiry-images/a.jpg'],
  answer: null as string | null,
  answeredAt: null as string | null,
  target: {
    kind: 'ORDER_ITEM',
    id: 11,
    orderId: 3,
    orderNo: 'B-3',
    title: '달빛 서점의 고양이',
    bought: true,
  },
};
const ordered = {
  id: 11,
  title: '달빛 서점의 고양이',
  orderedAt: createdAt,
  bought: true,
  memberTrade: false,
};

it('로그인하지 않아도 자주 묻는 질문을 유형별로 본다', async () => {
  answers['/api/faqs'] = {
    body: {
      faqs: [
        { id: 1, category: 'ORDER', question: '배송비는?', answer: '3,000원' },
        { id: 2, category: 'ETC', question: '전자책은?', answer: '없습니다.' },
      ],
    },
  };
  await open();
  await press('마이페이지');
  await press('고객센터');
  expect(text()).not.toContain('3,000원');
  await press('배송비는?');
  expect(text()).toContain('3,000원');
  await press('기타');
  expect(text()).not.toContain('배송비는?');
  expect(text()).toContain('전자책은?');
  await press('문의하기');
  expect(text()).toContain('로그인이 필요합니다.');
});

it('유형에 맞는 내역과 사진을 붙여 문의한다', async () => {
  answers['/api/faqs'] = { body: { faqs: [] } };
  answers['/api/inquiry-targets'] = {
    body: {
      orderItems: [
        ordered,
        { ...ordered, id: 12, title: '판 책', bought: false, memberTrade: true },
      ],
      buybacks: [],
    },
  };
  answers['/api/inquiries'] = { status: 201, body: { id: 5 } };
  answers['/api/inquiries/5'] = { body: inquiry };
  jest.mocked(launchImageLibrary).mockResolvedValueOnce({
    assets: [{ uri: 'file:///a.jpg', type: 'image/jpeg', fileName: 'a.jpg' }],
  });
  await saveLogin();
  await open();
  for (const name of ['마이페이지', '고객센터', '문의하기']) await press(name);
  await press('문의 등록');
  expect(text()).toContain('문의 유형을 선택해 주세요.');
  expect(calls.some(({ method }) => method === 'POST')).toBe(false);

  await press('주문·배송');
  expect(text()).not.toContain('판 책');
  await press('달빛 서점의 고양이 (2026. 12. 22 주문)');
  await type('제목', '언제 오나요?');
  await type('내용', '배송이 궁금합니다.');
  await press('사진 고르기');
  await press('문의 등록');
  const { body } = calls.find(({ method }) => method === 'POST')!;
  expect(body.slice(0, 4)).toEqual([
    ['category', 'ORDER'],
    ['title', '언제 오나요?'],
    ['content', '배송이 궁금합니다.'],
    ['orderItemId', '11'],
  ]);
  expect(body[4][0]).toBe('images');
  expect(text()).toContain('답변 대기');
  expect(text()).toContain('달빛 서점의 고양이 (주문번호 B-3)');
});

it('답변을 기다리는 문의만 고치거나 지운다', async () => {
  answers['/api/faqs'] = { body: { faqs: [] } };
  answers['/api/inquiries'] = list('inquiries', [inquiry]);
  answers['/api/inquiries/5'] = { body: inquiry };
  // 첨부한 주문이 최근 목록에 없어도 그대로 남길 수 있다.
  answers['/api/inquiry-targets'] = { body: { orderItems: [], buybacks: [] } };
  await saveLogin();
  await open();
  for (const name of ['마이페이지', '고객센터', '내 문의 내역']) {
    await press(name);
  }
  await press('언제 오나요?');
  await press('문의 수정');
  await type('제목', '고친 제목');
  await press('문의 고치기');
  const edited = calls.find(({ method }) => method === 'PUT')!;
  expect(edited.body).toEqual([
    ['category', 'ORDER'],
    ['title', '고친 제목'],
    ['content', '배송이 궁금합니다.'],
    ['orderItemId', '11'],
    ['keepImageUrls', '/api/inquiry-images/a.jpg'],
  ]);

  // 지우는 사이에 답변이 등록되면 답변을 보여준다.
  await press('문의 삭제');
  answers['/api/inquiries/5'] = {
    status: 409,
    body: { code: 'ALREADY_ANSWERED', message: '답변이 등록된 문의입니다.' },
  };
  await answerAlert('삭제');
  expect(lastCall('/api/inquiries/5')).toMatchObject({ method: 'GET' });
  expect(calls.some(({ method }) => method === 'DELETE')).toBe(true);
  expect(text()).toContain('답변이 등록된 문의입니다.');
});

it('답변이 등록되면 답변을 보여주고 고치는 버튼을 숨긴다', async () => {
  answers['/api/notifications/unread-count'] = { body: { unreadCount: 1 } };
  answers['/api/notifications'] = list('notifications', [
    {
      id: 1,
      title: '문의 답변 등록',
      content: '답변이 등록되었습니다.',
      linkPath: '/support/inquiries/5',
      read: true,
      createdAt,
    },
  ]);
  answers['/api/inquiries/5'] = {
    body: {
      ...inquiry,
      status: 'ANSWERED',
      answer: '내일 도착합니다.',
      answeredAt: createdAt,
    },
  };
  await saveLogin();
  await open();
  await press('마이페이지');
  await press('알림함 (읽지 않음 1)');
  await press('문의 답변 등록');
  expect(text()).toContain('내일 도착합니다.');
  expect(text()).not.toContain('문의 수정');
});

// ---------- 회원 중고: 판매자, 질문, 신고 (FR-SC-09, FR-MK-12, FR-MK-18) ----------

const member = {
  id: 31,
  price: 9000,
  grade: 'GOOD',
  shippingFee: 3000,
  description: null,
  ownerNote: null,
  imageUrls: [],
  sellerId: 1,
  sellerNickname: '책방주인',
  sellerRating: null,
  acceptsOffers: false,
  questionCount: 1,
};
const detail = {
  id: 7,
  isbn: '9788900000015',
  title: '달빛 서점의 고양이',
  author: '한지우',
  publisher: '북네스트',
  publishedDate: null,
  listPrice: 20000,
  coverUrl: null,
  description: null,
  toc: null,
  ratingAvg: 0,
  reviewCount: 0,
  newProduct: null,
  buybackProducts: [],
  memberProducts: [member],
};
const asked = {
  id: 8,
  nickname: '책***',
  question: '낙서가 있나요?',
  answer: null as string | null,
  createdAt,
  answeredAt: null,
  isMine: true,
};
const productOf = (sellerId: number) => ({
  product: { ...member, bookId: 7, title: detail.title, status: 'ON_SALE', sellerId },
});
const name = '책방주인님의 중고 9,000원';

async function openBook() {
  answers['/api/books/7'] = { body: detail };
  answers['/api/books/7/reviews'] = list('reviews', []);
  answers['/api/price-offers'] = { body: { offers: [] } };
  await open();
  await press(detail.title);
}

it('로그인하지 않아도 판매자의 다른 책과 질문을 본다', async () => {
  answers['/api/sellers/1'] = list(
    'products',
    [{ ...member, bookId: 9, title: '바다 서점' }],
    { nickname: '책방주인', rating: 4.5, bundleDiscount: 1000 },
  );
  answers['/api/products/31/questions'] = list('questions', [asked], productOf(1));
  await openBook();
  await press('책방주인님의 다른 책 보기');
  expect(text()).toContain('판매자 평점 4.5 / 5');
  expect(text()).toContain('1,000원을 할인합니다.');
  expect(text()).toContain('바다 서점');
  await press(`${name} 질문 1개 보기`);
  expect(text()).toContain('낙서가 있나요?');
  expect(text()).toContain('로그인하고 질문하기');
});

it('질문하고, 답변 전에는 내 질문을 지운다', async () => {
  answers['/api/products/31/questions'] = list('questions', [asked], productOf(1));
  answers['/api/product-questions/8'] = { status: 204, body: null };
  await saveLogin();
  await openBook();
  await press(`${name} 질문 1개 보기`);
  await press('질문 등록');
  expect(text()).toContain('질문을 입력해 주세요.');
  await type('판매 회원에게 질문하기', '사진을 더 볼 수 있나요?');
  await press('질문 등록');
  expect(calls.find(({ method }) => method === 'POST')).toMatchObject({
    path: '/api/products/31/questions',
    body: { question: '사진을 더 볼 수 있나요?' },
  });
  await press('질문 삭제');
  await answerAlert('삭제');
  expect(lastCall('/api/product-questions/8')?.method).toBe('DELETE');
});

it('판매 회원은 알림에서 질문을 열어 한 번만 답한다', async () => {
  answers['/api/notifications/unread-count'] = { body: { unreadCount: 0 } };
  answers['/api/notifications'] = list('notifications', [
    {
      id: 1,
      title: '상품 질문 등록',
      content: '질문이 올라왔습니다.',
      linkPath: '/products/31/questions',
      read: true,
      createdAt,
    },
  ]);
  answers['/api/products/31/questions'] = list(
    'questions',
    [{ ...asked, isMine: false }],
    productOf(2),
  );
  answers['/api/product-questions/8/answer'] = { status: 201, body: {} };
  await saveLogin();
  await open();
  for (const label of ['마이페이지', '알림함', '상품 질문 등록']) {
    await press(label);
  }
  expect(text()).not.toContain('판매 회원에게 질문하기');
  await type('답변하기', '없습니다.');
  await press('답변 등록');
  expect(lastCall('/api/product-questions/8/answer')).toBeUndefined();
  await answerAlert('등록');
  expect(lastCall('/api/product-questions/8/answer')?.body).toEqual({
    answer: '없습니다.',
  });
});

it('판매 글을 신고한다', async () => {
  answers['/api/products/31/reports'] = { status: 201, body: {} };
  await saveLogin();
  await openBook();
  await press(`${name} 신고`);
  await press('신고하기');
  expect(text()).toContain('신고 사유를 선택해 주세요.');
  await press('거짓 정보');
  await type('상세 내용', '다른 책 사진입니다.');
  await press('신고하기');
  expect(lastCall('/api/products/31/reports')?.body).toEqual({
    reason: 'FALSE_INFO',
    detail: '다른 책 사진입니다.',
  });
  expect(text()).toContain('신고를 접수했습니다.');
});

// ---------- 제일 싼 조합 찾기 (FR-OR-11) ----------

const cartItem = (productId: number, title: string) => ({
  productId,
  bookId: productId,
  title,
  coverUrl: null,
  type: 'NEW',
  grade: null,
  price: 9000,
  offered: false,
  priceWhenAdded: 9000,
  quantity: 1,
  status: 'AVAILABLE',
  selected: true,
});
const groupOf = (items: object[], changes: object = {}) => ({
  sellerId: null,
  sellerNickname: null,
  itemsAmount: 18000,
  bundleDiscount: null,
  discountAmount: 0,
  shippingFee: 3000,
  items,
  ...changes,
});

it('조합을 찾아 비교한 뒤에만 장바구니를 바꾼다', async () => {
  const items = [cartItem(1, '달빛 서점'), cartItem(2, '바다 서점')];
  const amounts = { itemsAmount: 18000, discountAmount: 0, shippingFee: 3000 };
  const current = { ...amounts, groups: [groupOf(items)], totalAmount: 21000 };
  const used = { ...cartItem(3, '바다 서점'), type: 'MEMBER', grade: 'GOOD', price: 5000 };
  const best = {
    ...amounts,
    groups: [groupOf([items[0], used], { sellerId: 1, sellerNickname: '책방주인' })],
    totalAmount: 17000,
  };
  answers['/api/cart-items'] = { body: { ...current } };
  answers['/api/cart-combinations'] = {
    body: { duplicated: [], unmatched: [], current, best, isBetter: true },
  };
  await saveLogin();
  await open();
  await press('장바구니');
  await press('제일 싼 조합 찾기');
  await press('직매입 중고');
  await press('상');
  await press('조합 찾기');
  expect(decodeURIComponent(lastCall('/api/cart-combinations')!.path)).toBe(
    '/api/cart-combinations?selected=1,2&types=NEW,MEMBER&minGrade=GOOD',
  );
  expect(text()).toContain('4,000원을 아낄 수 있습니다.');
  expect(text()).toContain('바다 서점 바뀜');
  expect(calls.some(({ method }) => method === 'POST')).toBe(false);

  answers['/api/cart-combinations'] = { status: 204, body: null };
  await press('찾은 조합으로 장바구니 바꾸기');
  expect(lastCall('/api/cart-combinations')?.body).toEqual({
    items: [
      { productId: 1, price: 9000 },
      { productId: 3, price: 5000 },
    ],
    totalAmount: 17000,
  });
  expect(lastCall('/api/cart-items')).toBe(calls.at(-1));
});
