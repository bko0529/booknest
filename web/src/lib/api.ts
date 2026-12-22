import { cookies } from "next/headers";
import { redirect } from "next/navigation";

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

export type Me = {
  id: number;
  nickname: string;
  role: "USER" | "ADMIN";
  email: string;
  name: string;
  birthDate: string;
  phone: string;
  pointBalance: number;
};

// 브라우저가 보낸 로그인 쿠키를 Express에 그대로 전달한다. 로그인하지 않았으면 null.
export async function getMe(): Promise<Me | null> {
  const session = (await cookies()).get("session")?.value;
  if (!session) return null;
  try {
    const res = await fetch(`${backendUrl}/api/users/me`, {
      cache: "no-store",
      headers: { Cookie: `session=${session}` },
    });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

// 로그인해야 볼 수 있는 화면에서 쓴다. 로그인하지 않았으면 로그인 화면으로 보낸다.
export async function requireMe(): Promise<Me> {
  return (await getMe()) ?? redirect("/login");
}
