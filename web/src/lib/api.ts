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
