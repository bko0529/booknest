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

const product = {
  id: 31,
  price: 9100,
  grade: 'GOOD',
  shippingFee: 0,
  description: '깨끗합니다.',
  ownerNote: null,
  imageUrls: [],
  sellerId: 1,
  sellerNickname: '책방주인',
  sellerRating: null,
  questionCount: 0,
  acceptsOffers: true,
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
  memberProducts: [product],
};
const mine = (changes: object = {}) => ({
  body: {
    offers: [
      {
        productId: 31,
        price: 7000,
        status: 'WAITING',
        expiresAt: '2026-12-30T03:00:00.000Z',
        count: 1,
        ...changes,
      },
    ],
  },
});
const list = (name: string, items: unknown[]) => ({
  body: { [name]: items, total: items.length, page: 1, pageSize: 20 },
});
const send = '책방주인님의 중고 9,100원에 가격 제안하기';

async function openBook() {
  await open();
  await press(detail.title);
}
async function openShop(...menus: string[]) {
  await saveLogin();
  await open();
  for (const menu of ['마이페이지', '내 상점', ...menus]) await press(menu);
}

beforeEach(() => {
  answers['/api/books/7'] = { body: detail };
  answers['/api/books/7/reviews'] = list('reviews', []);
  answers['/api/price-offers'] = { body: { offers: [] } };
  answers['/api/member-products'] = list('products', []);
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

it('판매가의 50% 이상, 판매가 미만으로 가격을 제안한다', async () => {
  answers['/api/products/31/offers'] = { status: 201, body: { id: 5 } };
  await saveLogin();
  await openBook();
  await press(send);
  // 9,100원의 절반은 4,550원이라 100원 단위로 올린다.
  for (const price of ['4500', '9100']) {
    await type('제안 가격 (원)', price);
    await press('제안하기');
    expect(text()).toContain('4,600원부터 9,000원까지 제안할 수 있습니다.');
  }
  await type('제안 가격 (원)', '7050');
  await press('제안하기');
  expect(text()).toContain('제안 가격을 100원 단위로 입력해 주세요.');
  expect(lastCall('/api/products/31/offers')).toBeUndefined();

  answers['/api/price-offers'] = mine({ price: 4600 });
  await type('제안 가격 (원)', '4600');
  await press('제안하기');
  expect(lastCall('/api/products/31/offers')).toMatchObject({
    method: 'POST',
    body: { price: 4600 },
    token: 'Bearer app-token',
  });
  expect(text()).toContain(
    '4,600원을 제안했습니다. 2026. 12. 30 12:00까지 답을 기다립니다.',
  );
});

it('비회원은 로그인하고, 가격 제안을 받지 않는 상품과 내 상품에는 제안할 수 없다', async () => {
  await openBook();
  expect(lastCall('/api/price-offers')).toBeUndefined();
  await press('로그인하고 책방주인님의 중고 9,100원에 가격 제안');
  expect(text()).toContain('비밀번호');
});

it.each([{ acceptsOffers: false }, { sellerId: 2 }])(
  '제안할 수 없는 상품에는 버튼이 없다: %p',
  async changes => {
    answers['/api/books/7'] = {
      body: { ...detail, memberProducts: [{ ...product, ...changes }] },
    };
    await saveLogin();
    await openBook();
    expect(text()).toContain('책방주인');
    expect(text()).not.toContain('가격 제안하기');
  },
);

it('거절되면 남은 횟수만큼 다시 제안하고, 수락되면 제안한 가격으로 산다', async () => {
  answers['/api/price-offers'] = mine({ status: 'REJECTED', count: 2 });
  await saveLogin();
  await openBook();
  expect(text()).toContain('7,000원 제안이 거절되었습니다.');
  expect(text()).toContain('가격 제안하기 (1번 남음)');
});

it('세 번 제안했으면 더 제안할 수 없다', async () => {
  answers['/api/price-offers'] = mine({ status: 'EXPIRED', count: 3 });
  await saveLogin();
  await openBook();
  expect(text()).toContain('이 상품에는 더 제안할 수 없습니다.');
});

it('수락된 제안은 구매 화면으로 이어진다', async () => {
  answers['/api/price-offers'] = mine({ status: 'ACCEPTED' });
  await saveLogin();
  await openBook();
  expect(text()).toContain('상품을 맡아 두지 않으므로');
  await press('제안한 가격으로 구매');
  expect(lastCall('/api/order-previews')?.path).toContain('31');
});

it('받은 제안을 확인하고 수락하거나 거절한다', async () => {
  const offer = {
    id: 5,
    productId: 31,
    bookId: 7,
    title: detail.title,
    coverUrl: null,
    grade: 'GOOD',
    listedPrice: 9100,
    price: 7000,
    status: 'WAITING',
    expiresAt: '2026-12-30T03:00:00.000Z',
    createdAt: '2026-12-28T03:00:00.000Z',
    buyerNickname: '책읽는이',
  };
  answers['/api/price-offers/received'] = list('offers', [offer]);
  answers['/api/price-offers/5/reject'] = {
    status: 409,
    body: { code: 'OFFER_ENDED', message: '이미 끝난 제안입니다.' },
  };
  answers['/api/price-offers/5/accept'] = { status: 204, body: null };
  await openShop('받은 가격 제안');
  const name = `책읽는이님의 「${detail.title}」 7,000원 제안`;
  await press(`${name} 거절`);
  expect(lastCall('/api/price-offers/5/reject')).toBeUndefined();
  await answerAlert('거절');
  // 실패해도 목록을 새로 받는다.
  expect(text()).toContain('이미 끝난 제안입니다.');
  expect(calls.at(-1)?.path).toBe('/api/price-offers/received?page=1');

  await press(`${name} 수락`);
  await answerAlert('수락');
  expect(lastCall('/api/price-offers/5/accept')?.method).toBe('POST');
});
