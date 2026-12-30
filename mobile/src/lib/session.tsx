import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useState,
} from 'react';
import * as Keychain from 'react-native-keychain';
import {
  type ApiError,
  getJson,
  postJson,
  setOnExpired,
  setToken,
} from './api';

export type User = { id: number; nickname: string };
export type LoginInput = {
  email: string;
  password: string;
  verificationToken?: string;
};
type Session = {
  user: User | null;
  // 저장된 로그인을 확인하는 중이면 false
  ready: boolean;
  login: (input: LoginInput) => Promise<ApiError | null>;
  logout: () => Promise<void>;
  // 서버에서 이미 로그인이 풀렸을 때 이 휴대폰에 저장된 로그인만 지운다.
  forget: () => Promise<void>;
};

const service = 'booknest.session';

// 토큰은 휴대폰의 보안 저장소에 둔다. 다른 휴대폰으로 옮겨지지 않게 한다.
const saveSession = (user: User, token: string) =>
  Keychain.setGenericPassword(JSON.stringify(user), token, {
    service,
    accessible: Keychain.ACCESSIBLE.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
const removeSession = () => Keychain.resetGenericPassword({ service });

const SessionContext = createContext<Session | null>(null);

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error('SessionProvider 안에서 써야 합니다.');
  return session;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setOnExpired(() => {
      setToken(null);
      setUser(null);
      removeSession().catch(() => {});
    });
    restore();

    async function restore() {
      // 저장소를 읽지 못하면 로그인하지 않은 것으로 보되, 저장된 값은 지우지 않는다.
      const saved = await Keychain.getGenericPassword({ service }).catch(
        () => false as const,
      );
      if (saved) {
        setToken(saved.password);
        setUser(JSON.parse(saved.username));
      }
      setReady(true);
      if (!saved) return;
      // 만료됐으면 위의 setOnExpired가 로그아웃한다. 연결이 안 되면 로그인을 유지한다.
      const me = await getJson<User>('/api/users/me');
      if (me.ok) setUser({ id: me.data.id, nickname: me.data.nickname });
    }
  }, []);

  async function login(input: LoginInput): Promise<ApiError | null> {
    const result = await postJson<{ user: User; token: string }>(
      '/api/auth/login',
      { ...input, client: 'APP' },
    );
    if (!result.ok) return result.error;
    const { token, user: found } = result.data;
    const next = { id: found.id, nickname: found.nickname };
    setToken(token);
    setUser(next);
    // 저장하지 못해도 앱을 끌 때까지는 쓸 수 있다.
    await saveSession(next, token).catch(() => {});
    return null;
  }

  async function logout(): Promise<void> {
    // 서버에 연결되지 않아도 이 휴대폰에서는 로그아웃한다.
    await postJson('/api/auth/logout');
    await forget();
  }

  async function forget(): Promise<void> {
    setToken(null);
    setUser(null);
    await removeSession().catch(() => {});
  }

  return (
    <SessionContext value={{ user, ready, login, logout, forget }}>
      {children}
    </SessionContext>
  );
}
