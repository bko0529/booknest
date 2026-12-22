const backendUrl = process.env.BACKEND_URL ?? "http://localhost:4000";

export type Health = { status: "ok"; tables: number };

// Next.js 서버에서 Express를 직접 부른다.
export async function getHealth(): Promise<Health | null> {
  try {
    const res = await fetch(`${backendUrl}/api/health`, { cache: "no-store" });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

export type Term = { type: string; version: string; title: string; content: string };

export async function getTerms(): Promise<Term[] | null> {
  try {
    const res = await fetch(`${backendUrl}/api/terms`, { cache: "no-store" });
    return res.ok ? (await res.json()).terms : null;
  } catch {
    return null;
  }
}
