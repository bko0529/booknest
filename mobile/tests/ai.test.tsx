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

const book = {
  isbn: '9788900000015',
  title: '달빛 서점의 고양이',
  author: '한지우',
  publisher: '북네스트',
  listPrice: 20000,
  coverUrl: null,
};
const consentRequired = {
  status: 403,
  body: { code: 'AI_CONSENT_REQUIRED', message: '동의가 필요합니다.' },
};
const photo = [
  'images',
  { uri: 'file:///photo.jpg', type: 'image/jpeg', name: 'photo.jpg' },
];
const count = (path: string) =>
  calls.filter(call => call.path === path && call.method === 'POST').length;

async function openShop(...menus: string[]) {
  await saveLogin();
  await open();
  for (const menu of ['마이페이지', '내 상점', ...menus]) await press(menu);
}

beforeEach(() => {
  answers['/api/member-products'] = {
    body: { products: [], total: 0, page: 1, pageSize: 20 },
  };
  answers['/api/member-products/seller-status'] = {
    body: { hasAccount: true, restrictedUntil: null },
  };
  answers['/api/recent-trades'] = { body: { grades: [], newPrice: null } };
  answers['/api/listing-drafts'] = {
    body: { books: [{ ...book, bookId: 7 }], added: 1 },
  };
  answers['/api/users/me/ai-consent'] = {
    body: {
      version: '1.0',
      title: 'AI 사용 동의',
      content: '사진을 외부로 보냅니다.',
      agreed: false,
    },
  };
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

const openForm = () =>
  openShop('여러 권 판매 준비', `${book.title} 판매 정보 입력하기`);

it('처음 쓰면 동의를 받고 하려던 일을 이어서 한다', async () => {
  answers['/api/ai-grades'] = consentRequired;
  await openForm();
  await press('AI에게 등급 물어보기');
  expect(text()).toContain('책 사진을 먼저 올려 주세요.');
  expect(count('/api/ai-grades')).toBe(0);

  await press('사진 고르기');
  await press('AI에게 등급 물어보기');
  expect(text()).toContain('사진을 외부로 보냅니다.');
  await press('동의하지 않기');
  expect(text()).not.toContain('사진을 외부로 보냅니다.');
  expect(count('/api/ai-grades')).toBe(1);

  await press('AI에게 등급 물어보기');
  answers['/api/ai-grades'] = {
    body: { suggestion: { grade: 'GOOD', reason: '모서리가 닳았습니다.' } },
  };
  await press('동의하고 쓰기');
  expect(calls.find(({ method }) => method === 'PUT')).toMatchObject({
    path: '/api/users/me/ai-consent',
    body: { version: '1.0' },
  });
  expect(lastCall('/api/ai-grades')?.body).toEqual([photo]);
  expect(text()).toContain('AI 제안: 상');
  // 등급은 자동으로 고르지 않는다.
  await press('판매 등록하기');
  expect(text()).toContain('등급을 선택해 주세요.');

  // 사진을 바꾸면 예전 제안은 숨긴다.
  await press('사진 1 빼기');
  expect(text()).not.toContain('AI 제안');
});

it('상태 설명의 초안을 채우고, 이미 쓴 글은 물어보고 바꾼다', async () => {
  const path = '/api/ai-descriptions';
  answers[path] = { body: { description: '깨끗한 책입니다.' } };
  await openForm();
  await press('사진 고르기');
  await press('AI로 상태 설명 초안 쓰기');
  expect(text()).toContain('9 / 500자');
  expect(text()).toContain('초안을 채웠습니다.');
  expect(count('/api/member-products')).toBe(0);

  await press('AI로 상태 설명 초안 쓰기');
  expect(count(path)).toBe(1);
  answers[path] = { body: { description: null } };
  await answerAlert('바꾸기');
  expect(count(path)).toBe(2);
  expect(text()).toContain('사진으로는 책의 상태를 알기 어렵습니다.');
  expect(text()).toContain('9 / 500자');
});

it('책장 사진에서 찾은 책 중 고른 것만 판매 준비 목록에 담는다', async () => {
  answers['/api/shelf-photos'] = {
    body: {
      candidates: [book, { ...book, isbn: '9788900000022', title: '골목길' }],
      notFound: ['아무도 모르는 책'],
    },
  };
  await openShop('여러 권 판매 준비');
  expect(text()).toContain('판매 준비 목록 1권');
  await press('AI로 책 찾기');
  expect(text()).toContain('책장 사진을 먼저 올려 주세요.');
  await press('사진 고르기');
  await press('AI로 책 찾기');
  expect(text()).toContain('· 아무도 모르는 책');
  await press('고른 책 0권 담기');
  expect(text()).toContain('담을 책을 골라 주세요.');
  await press('골목길 고르기');
  await press('고른 책 1권 담기');
  expect(
    calls.find(
      ({ path, method }) => path === '/api/listing-drafts' && method === 'POST',
    )?.body,
  ).toEqual({ isbns: ['9788900000022'] });
  expect(jest.mocked(Alert.alert).mock.calls.at(-1)?.[1]).toContain('1권을');
  expect(text()).not.toContain('아무도 모르는 책');

  answers['/api/listing-drafts/7'] = { status: 204, body: null };
  answers['/api/listing-drafts'] = { body: { books: [] } };
  await press(`${book.title} 목록에서 빼기`);
  expect(lastCall('/api/listing-drafts/7')?.method).toBe('DELETE');
  expect(text()).toContain('아직 담은 책이 없습니다.');
});

it('AI가 책을 찾지 못해도 직접 찾아 담을 수 있다', async () => {
  answers['/api/shelf-photos'] = {
    status: 502,
    body: { code: 'EXTERNAL_API_ERROR', message: 'AI에 연결하지 못했습니다.' },
  };
  answers['/api/book-lookups'] = { body: { books: [book] } };
  answers['/api/listing-drafts'] = { body: { books: [], added: 0 } };
  await openShop('여러 권 판매 준비');
  await press('사진 고르기');
  await press('AI로 책 찾기');
  expect(text()).toContain('아래에서 책을 직접 찾을 수도 있습니다.');
  await type(
    '담을 책 찾기 (ISBN 또는 제목). 찾은 책을 누르면 담깁니다.',
    '달빛',
  );
  await press('찾기');
  await press(book.title);
  expect(jest.mocked(Alert.alert).mock.calls.at(-1)?.[1]).toBe(
    '이미 판매 준비 목록에 있는 책입니다.',
  );
});

it('취향과 예산을 적어 책을 추천받고, 실패하면 검색으로 간다', async () => {
  const path = '/api/book-recommendations';
  answers[path] = {
    body: {
      books: [
        { ...book, id: 7, lowestPrice: 9000, reason: '밤에 어울립니다.' },
      ],
    },
  };
  await saveLogin();
  await open();
  await press('제목을 모르면 AI로 책 찾기');
  await press('책 추천받기');
  expect(text()).toContain('읽고 싶은 상황이나 취향을 적어 주세요.');
  expect(text()).toContain('한 권의 예산을 숫자로 입력해 주세요.');
  expect(count(path)).toBe(0);
  await type('어떤 책을 읽고 싶나요?', ' 밤에 읽을 책 ');
  await type('한 권의 예산 (원)', '15000');
  await press('책 추천받기');
  expect(lastCall(path)?.body).toEqual({ wish: '밤에 읽을 책', budget: 15000 });
  expect(text()).toContain('추천 책 1권');
  expect(text()).toContain('9,000원부터');
  expect(text()).toContain('밤에 어울립니다.');

  answers[path] = {
    status: 429,
    body: { code: 'AI_LIMIT', message: '오늘은 모두 썼습니다.' },
  };
  await press('책 추천받기');
  expect(text()).toContain('오늘은 모두 썼습니다.');
  expect(text()).not.toContain('추천 책');
  await press('도서 검색으로 찾기');
  expect(lastCall('/api/books')).toBeDefined();
});
