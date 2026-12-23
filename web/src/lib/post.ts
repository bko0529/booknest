export type ApiError = { code: string; message: string };
export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: ApiError };

const unknownError: ApiError = {
  code: "UNKNOWN",
  message: "서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.",
};

// 브라우저에서 /api로 보낸다. Next.js가 Express로 전달한다.
async function send<T>(path: string, init: RequestInit): Promise<ApiResult<T>> {
  try {
    const res = await fetch(path, init);
    const data = res.status === 204 ? null : await res.json();
    if (res.ok) return { ok: true, data };
    return { ok: false, error: data?.code && data?.message ? data : unknownError };
  } catch {
    return { ok: false, error: unknownError };
  }
}

const sendJson = <T>(method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: unknown) =>
  send<T>(path, {
    method,
    ...(body !== undefined && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });

// 사진처럼 파일이 있는 폼을 보낸다. Content-Type은 브라우저가 정한다.
export const postForm = <T>(path: string, body: FormData) => send<T>(path, { method: "POST", body });
export const putForm = <T>(path: string, body: FormData) => send<T>(path, { method: "PUT", body });
export const getJson = <T>(path: string) => sendJson<T>("GET", path);
export const postJson = <T>(path: string, body: unknown) => sendJson<T>("POST", path, body);
export const putJson = <T>(path: string, body: unknown) => sendJson<T>("PUT", path, body);
export const patchJson = <T>(path: string, body: unknown) => sendJson<T>("PATCH", path, body);
export const deleteJson = <T>(path: string, body: unknown) => sendJson<T>("DELETE", path, body);
