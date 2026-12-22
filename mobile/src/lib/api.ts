import Constants from "expo-constants";

// 휴대폰에서 localhost는 휴대폰 자신을 뜻한다.
// 그래서 개발 중에는 Expo를 실행한 맥북의 주소를 자동으로 찾아 쓴다.
function getApiUrl(): string {
  if (process.env.EXPO_PUBLIC_API_URL) return process.env.EXPO_PUBLIC_API_URL;
  const host = Constants.expoConfig?.hostUri?.split(":")[0] ?? "localhost";
  return `http://${host}:4000`;
}

export const apiUrl = getApiUrl();

export type Health = { status: "ok"; tables: number };

export async function getHealth(): Promise<Health | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`${apiUrl}/api/health`, { signal: controller.signal });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
