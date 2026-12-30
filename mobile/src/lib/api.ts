import { TurboModuleRegistry, type TurboModule } from 'react-native';

interface SourceCode extends TurboModule {
  getConstants(): { scriptURL: string | null };
}

const PORT = 4000;
const TIMEOUT_MS = 15_000;
// 사진은 보내는 데 오래 걸린다.
const UPLOAD_TIMEOUT_MS = 60_000;
// 서버가 AI의 답을 25초까지 기다리므로 그보다 길게 둔다.
export const AI_TIMEOUT_MS = 30_000;

// 휴대폰에서 localhost는 휴대폰 자신을 뜻한다.
// 그래서 개발 중에는 앱 코드를 내려받은 컴퓨터의 주소를 찾아 API 주소로 쓴다.
export function getApiUrl(scriptUrl: string | null | undefined): string {
  const host = scriptUrl?.match(/^https?:\/\/([^/:]+)/)?.[1] ?? 'localhost';
  return `http://${host}:${PORT}`;
}

export const apiUrl = getApiUrl(
  TurboModuleRegistry.get<SourceCode>('SourceCode')?.getConstants().scriptURL,
);

export type ApiError = { code: string; message: string };
export type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: ApiError };

const unknownError: ApiError = {
  code: 'UNKNOWN',
  message: '서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.',
};

// 로그인 토큰은 lib/session.tsx가 넣고 지운다.
let token: string | null = null;
let onExpired = () => {};
export const setToken = (value: string | null) => {
  token = value;
};
// 로그인이 만료되었을 때 할 일을 정한다.
export const setOnExpired = (callback: () => void) => {
  onExpired = callback;
};

async function send<T>(
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  body?: unknown,
  timeoutMs = TIMEOUT_MS,
): Promise<ApiResult<T>> {
  const sentToken = token;
  // 사진이 들어 있으면 형식(Content-Type)은 휴대폰이 정한다.
  const isForm = body instanceof FormData;
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(),
    isForm ? UPLOAD_TIMEOUT_MS : timeoutMs,
  );
  try {
    const res = await fetch(`${apiUrl}${path}`, {
      method,
      headers: {
        ...(sentToken && { Authorization: `Bearer ${sentToken}` }),
        ...(body !== undefined &&
          !isForm && { 'Content-Type': 'application/json' }),
      },
      body: body === undefined || isForm ? body : JSON.stringify(body),
      signal: controller.signal,
    });
    const data = res.status === 204 ? null : await res.json();
    if (res.ok) return { ok: true, data };
    const error = data?.code && data?.message ? data : unknownError;
    // 기다리는 사이에 다시 로그인했으면 새 로그인은 그대로 둔다.
    if (error.code === 'LOGIN_REQUIRED' && sentToken && sentToken === token) {
      onExpired();
    }
    return { ok: false, error };
  } catch {
    return { ok: false, error: unknownError };
  } finally {
    clearTimeout(timer);
  }
}

export const getJson = <T>(path: string) => send<T>('GET', path);
export const postJson = <T>(path: string, body?: unknown, timeoutMs?: number) =>
  send<T>('POST', path, body, timeoutMs);
export const putJson = <T>(path: string, body?: unknown) =>
  send<T>('PUT', path, body);
export const patchJson = <T>(path: string, body?: unknown) =>
  send<T>('PATCH', path, body);
// 글과 사진을 함께 보낸다. form은 lib/photos.ts의 toForm으로 만든다.
export const postForm = <T>(path: string, form: FormData) =>
  send<T>('POST', path, form);
export const putForm = <T>(path: string, form: FormData) =>
  send<T>('PUT', path, form);
export const deleteJson = <T>(path: string) => send<T>('DELETE', path);

// [["types", "NEW"], ["types", "MEMBER"]] → "types=NEW&types=MEMBER". 빈 값은 뺀다.
export const toQuery = (values: [string, string][]) =>
  values
    .filter(([, value]) => value.trim())
    .map(([name, value]) => `${name}=${encodeURIComponent(value.trim())}`)
    .join('&');

// 서버에 저장한 사진은 "/api/..."로 온다. 웹에만 있는 그림처럼 앱에서 열 수 없으면 null
export function getImageUrl(url: string | null): string | null {
  if (url?.startsWith('/api/')) return `${apiUrl}${url}`;
  return url && /^https?:\/\//.test(url) ? url : null;
}

// 분쟁 사진처럼 본인만 볼 수 있는 사진도 있어서, 북네스트 서버의 사진에는 로그인 토큰을 함께 보낸다.
export const imageSource = (uri: string) =>
  token && uri.startsWith(`${apiUrl}/api/`)
    ? { uri, headers: { Authorization: `Bearer ${token}` } }
    : { uri };
