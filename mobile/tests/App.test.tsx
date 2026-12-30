import * as Keychain from 'react-native-keychain';
import ReactTestRenderer from 'react-test-renderer';
import App from '../src/App';
import { setToken } from '../src/lib/api';

type Answer = { status?: number; body: unknown };
type Call = { path: string; body: any; token: string | undefined };

const book = {
  id: 7,
  title: '달빛 서점의 고양이',
  author: '한지우',
  publisher: '북네스트',
  coverUrl: null,
  newPrice: 13500,
  newStatus: 'ON_SALE',
  usedLowestPrice: 9000,
  buybackCount: 0,
  memberCount: 1,
  ratingAvg: 0,
  reviewCount: 0,
};
const user = { id: 2, nickname: '책읽는이' };
const loginRequired: Answer = {
  status: 401,
  body: { code: 'LOGIN_REQUIRED', message: '로그인이 필요합니다.' },
};

let answers: Record<string, Answer>;
let calls: Call[];
let screen: ReactTestRenderer.ReactTestRenderer;

beforeEach(async () => {
  calls = [];
  setToken(null);
  await Keychain.resetGenericPassword();
  answers = {
    '/api/books/featured': {
      body: { bestsellers: [], newReleases: [book], usedBooks: [] },
    },
    '/api/books': { body: { books: [book], total: 1, page: 1, pageSize: 20 } },
    '/api/auth/login': { body: { user, token: 'app-token' } },
    '/api/auth/logout': { status: 204, body: null },
    '/api/users/me': { body: user },
    '/api/identity-verifications': { body: { verificationToken: 'verified' } },
  };
  globalThis.fetch = jest.fn(async (url: string, options: any) => {
    const path = url.replace(/^http:\/\/[^/]+/, '');
    calls.push({
      path,
      body: options.body && JSON.parse(options.body),
      token: options.headers.Authorization,
    });
    const answer = answers[path.split('?')[0]];
    if (!answer) throw new Error(`연결 실패: ${path}`);
    const status = answer.status ?? 200;
    return { ok: status < 400, status, json: async () => answer.body };
  }) as unknown as typeof fetch;
});
afterEach(() => ReactTestRenderer.act(async () => screen.unmount()));

const wait = () =>
  ReactTestRenderer.act(async () => {
    await new Promise<void>(resolve => setTimeout(resolve, 20));
  });
async function open() {
  await ReactTestRenderer.act(async () => {
    screen = ReactTestRenderer.create(<App />);
  });
  await wait();
}
// 화면에 있는 글자를 모두 이어 붙인다.
const text = () => {
  const read = (node: any): string =>
    typeof node === 'string'
      ? node
      : (Array.isArray(node) ? node : node?.children ?? []).map(read).join('');
  return read(screen.toJSON());
};

// 같은 이름이 여러 개면 가장 나중에 열린 화면의 것을 고른다.
const byLabel = (label: string, handler: string) => {
  const find = (name: string) =>
    screen.root
      .findAll(
        ({ props }) =>
          typeof props[handler] === 'function' && props[name] === label,
      )
      .at(-1);
  const found =
    find('title') ??
    find('label') ??
    find('accessibilityLabel') ??
    find('aria-label');
  if (!found) throw new Error(`화면에 없습니다: ${label}`);
  return found;
};
async function press(label: string) {
  await ReactTestRenderer.act(async () =>
    byLabel(label, 'onPress').props.onPress({
      preventDefault() {},
      defaultPrevented: false,
    }),
  );
  await wait();
}
const type = (label: string, value: string) =>
  ReactTestRenderer.act(async () =>
    byLabel(label, 'onChangeText').props.onChangeText(value),
  );
async function openLogin() {
  await open();
  await press('내 정보');
  await press('로그인');
}
async function restart() {
  await ReactTestRenderer.act(async () => screen.unmount());
  setToken(null);
  await open();
}
const saveLogin = () =>
  Keychain.setGenericPassword(JSON.stringify(user), 'app-token');
const lastCall = (path: string) =>
  calls.filter(call => call.path.split('?')[0] === path).at(-1);

test('홈에서 신간을 보여주고, 비어 있는 목록은 안내한다', async () => {
  await open();
  expect(text()).toContain('달빛 서점의 고양이');
  expect(text()).toContain('13,500원');
  expect(text()).toContain('판매 중인 중고 책이 없습니다.');
  // 로그인한 적이 없으면 회원 정보를 묻지 않는다.
  expect(lastCall('/api/users/me')).toBeUndefined();
});

test('서버에 연결되지 않으면 안내하고, 다시 시도할 수 있다', async () => {
  const saved = answers['/api/books/featured'];
  delete answers['/api/books/featured'];
  await open();
  expect(text()).toContain('서버에 연결하지 못했습니다.');
  answers['/api/books/featured'] = saved;
  await press('다시 시도');
  expect(text()).toContain('달빛 서점의 고양이');
});

test('홈에서 검색하면 검색 화면에서 그 검색어로 찾는다', async () => {
  await open();
  await type('도서 검색어', '달빛');
  await press('검색');
  expect(lastCall('/api/books')?.path).toBe(
    `/api/books?query=${encodeURIComponent('달빛')}&sort=ACCURACY&page=1`,
  );
  expect(text()).toContain('검색 결과 1권');
});

test('로그인하면 토큰을 보안 저장소에 두고, 다시 켜도 유지한다', async () => {
  await openLogin();
  await press('로그인');
  expect(text()).toContain('비밀번호를 입력해 주세요.');
  expect(lastCall('/api/auth/login')).toBeUndefined();

  await type('이메일 (아이디)', 'buyer@example.com');
  await type('비밀번호', 'Test1234!');
  await press('로그인');
  expect(lastCall('/api/auth/login')?.body).toEqual({
    email: 'buyer@example.com',
    password: 'Test1234!',
    client: 'APP',
  });
  expect(text()).toContain('책읽는이님, 반갑습니다.');
  expect(Keychain.setGenericPassword).toHaveBeenLastCalledWith(
    JSON.stringify(user),
    'app-token',
    {
      service: 'booknest.session',
      accessible: 'AccessibleWhenUnlockedThisDeviceOnly',
    },
  );

  await restart();
  expect(lastCall('/api/users/me')?.token).toBe('Bearer app-token');
  await press('내 정보');
  expect(text()).toContain('책읽는이님, 반갑습니다.');
});

test('휴면 회원은 본인인증을 하고 로그인한다', async () => {
  const success = answers['/api/auth/login'];
  answers['/api/auth/login'] = {
    status: 403,
    body: { code: 'ACCOUNT_DORMANT', message: '휴면 회원입니다.' },
  };
  await openLogin();
  await type('이메일 (아이디)', 'buyer@example.com');
  await type('비밀번호', 'Test1234!');
  await press('로그인');
  expect(text()).toContain('휴면 회원입니다.');

  await type('이름', '이회원');
  await type('생년월일', '2000010');
  await type('전화번호', '010-9900-2000');
  await press('본인인증하고 로그인');
  expect(text()).toContain('생년월일을 숫자 8자리로 입력해 주세요.');
  expect(lastCall('/api/identity-verifications')).toBeUndefined();

  answers['/api/auth/login'] = success;
  await type('생년월일', '20000102');
  await press('본인인증하고 로그인');
  expect(lastCall('/api/identity-verifications')?.body).toEqual({
    purpose: 'REACTIVATE',
    name: '이회원',
    birthDate: '2000-01-02',
    phone: '010-9900-2000',
  });
  expect(lastCall('/api/auth/login')?.body.verificationToken).toBe('verified');
  expect(text()).toContain('책읽는이님, 반갑습니다.');
});

test('로그인이 만료되면 저장한 토큰을 지운다', async () => {
  await saveLogin();
  answers['/api/users/me'] = loginRequired;
  await open();
  expect(await Keychain.getGenericPassword()).toBe(false);
  await press('내 정보');
  expect(text()).toContain('로그인하면 책을 사고팔 수 있습니다.');
});

test('서버에 연결되지 않으면 로그인을 유지한다', async () => {
  await saveLogin();
  delete answers['/api/users/me'];
  await open();
  await press('내 정보');
  expect(text()).toContain('책읽는이님, 반갑습니다.');
});

test('로그아웃하면 서버와 휴대폰에서 모두 지운다', async () => {
  await saveLogin();
  await open();
  await press('내 정보');
  await press('로그아웃');
  expect(lastCall('/api/auth/logout')?.token).toBe('Bearer app-token');
  expect(await Keychain.getGenericPassword()).toBe(false);
  await press('내 정보');
  expect(text()).toContain('로그인하면 책을 사고팔 수 있습니다.');
});
