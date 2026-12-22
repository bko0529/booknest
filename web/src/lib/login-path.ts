// 로그인한 뒤 보던 화면으로 돌아오게 주소를 붙인다.
export const loginPath = (next: string) => `/login?next=${encodeURIComponent(next)}` as const;

// 다른 사이트로 보내는 주소는 쓰지 않고 첫 화면으로 바꾼다.
export function safeNext(next: unknown): string {
  if (typeof next !== "string" || !next.startsWith("/")) return "/";
  const base = "http://booknest.invalid";
  try {
    const url = new URL(next, base);
    const path = url.pathname + url.search;
    // "/.//다른사이트"는 정리하면 "//다른사이트"가 되므로 정리한 뒤에도 확인한다.
    return url.origin === base && !path.startsWith("//") ? path : "/";
  } catch {
    return "/";
  }
}
