import { Alert } from 'react-native';
import * as Keychain from 'react-native-keychain';
import ReactTestRenderer from 'react-test-renderer';
import App from '../src/App';
import { setToken } from '../src/lib/api';

export type Answer = { status?: number; body: unknown };
type Call = {
  method: string;
  path: string;
  body: any;
  token: string | undefined;
};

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
export const user = { id: 2, nickname: '책읽는이' };
export const loginRequired: Answer = {
  status: 401,
  body: { code: 'LOGIN_REQUIRED', message: '로그인이 필요합니다.' },
};

// 사진과 함께 보낸 값은 [이름, 값] 목록으로 바꾼다.
const readBody = (body: any) =>
  body instanceof FormData ? (body as any)._parts : body && JSON.parse(body);

export let answers: Record<string, Answer>;
export let calls: Call[];
let screen: ReactTestRenderer.ReactTestRenderer;

// 테스트마다 answers에 서버의 답을 넣고, calls로 앱이 보낸 요청을 확인한다.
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
      method: options.method,
      path,
      body: readBody(options.body),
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
export async function open() {
  await ReactTestRenderer.act(async () => {
    screen = ReactTestRenderer.create(<App />);
  });
  await wait();
}
// 화면에 있는 글자를 모두 이어 붙인다.
export const text = () => {
  const read = (node: any): string =>
    typeof node === 'string'
      ? node
      : (Array.isArray(node) ? node : node?.children ?? []).map(read).join('');
  return read(screen.toJSON());
};
const textIn = (node: ReactTestRenderer.ReactTestInstance): string =>
  node.children
    .map(child => (typeof child === 'string' ? child : textIn(child)))
    .join('');

// 같은 이름이 여러 개면 가장 나중에 열린 화면의 것을 고른다.
const byLabel = (label: string, handler: string) => {
  const find = (name: string) =>
    screen.root
      .findAll(
        ({ props }) =>
          typeof props[handler] === 'function' && props[name] === label,
      )
      .at(-1);
  const byText = (matches: (read: string) => boolean) =>
    screen.root
      .findAll(
        node =>
          typeof node.props[handler] === 'function' && matches(textIn(node)),
      )
      .at(-1);
  const found =
    find('title') ??
    find('label') ??
    find('accessibilityLabel') ??
    find('aria-label') ??
    // 이름이 따로 없으면 안에 적힌 글자로 찾는다. 글자가 똑같은 것이 먼저다.
    byText(read => read === label) ??
    byText(read => read.includes(label));
  if (!found) throw new Error(`화면에 없습니다: ${label}`);
  return found;
};
// 카메라가 바코드를 읽은 것처럼 한다.
export const scan = (code: string) =>
  run(() =>
    screen.root
      .findAll(({ props }) => typeof props.onReadCode === 'function')
      .at(-1)!
      .props.onReadCode({ nativeEvent: { codeStringValue: code } }),
  );
// 화면 밖의 창(Alert)에서 버튼을 누른 것처럼 callback을 부른다.
export async function run(callback: () => void) {
  await ReactTestRenderer.act(async () => callback());
  await wait();
}
// 확인 창에서 단추를 누른 것처럼 한다. Alert.alert을 가짜로 바꾼 테스트에서 쓴다.
export async function answerAlert(button: string) {
  const buttons = jest.mocked(Alert.alert).mock.calls.at(-1)?.[2];
  await run(() =>
    buttons?.find(({ text: name }) => name === button)?.onPress?.(),
  );
}
export async function press(label: string) {
  await ReactTestRenderer.act(async () =>
    byLabel(label, 'onPress').props.onPress({
      preventDefault() {},
      defaultPrevented: false,
    }),
  );
  await wait();
}
export const type = (label: string, value: string) =>
  ReactTestRenderer.act(async () =>
    byLabel(label, 'onChangeText').props.onChangeText(value),
  );
export async function restart() {
  await ReactTestRenderer.act(async () => screen.unmount());
  setToken(null);
  await open();
}
export const saveLogin = () =>
  Keychain.setGenericPassword(JSON.stringify(user), 'app-token');
export const lastCall = (path: string) =>
  calls.filter(call => call.path.split('?')[0] === path).at(-1);
