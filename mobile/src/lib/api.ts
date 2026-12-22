import { TurboModuleRegistry, type TurboModule } from 'react-native';

interface SourceCode extends TurboModule {
  getConstants(): { scriptURL: string | null };
}

const PORT = 4000;

// 휴대폰에서 localhost는 휴대폰 자신을 뜻한다.
// 그래서 개발 중에는 앱 코드를 내려받은 컴퓨터의 주소를 찾아 API 주소로 쓴다.
export function getApiUrl(scriptUrl: string | null | undefined): string {
  const host = scriptUrl?.match(/^https?:\/\/([^/:]+)/)?.[1] ?? 'localhost';
  return `http://${host}:${PORT}`;
}

export const apiUrl = getApiUrl(
  TurboModuleRegistry.get<SourceCode>('SourceCode')?.getConstants().scriptURL,
);

export type Health = { status: 'ok'; tables: number };

export async function getHealth(): Promise<Health | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`${apiUrl}/api/health`, {
      signal: controller.signal,
    });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
