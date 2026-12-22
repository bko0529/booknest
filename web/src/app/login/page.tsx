import type { Metadata } from "next";
import { Suspense } from "react";
import { safeNext } from "@/lib/login-path";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "로그인 | 북네스트" };

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <main className="mx-auto max-w-lg px-6 py-12">
      <h1 className="mb-8 text-2xl font-bold">로그인</h1>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <Login searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Login({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const { next } = await searchParams;
  return (
    <>
      {next && <p className="mb-6">로그인이 필요한 기능입니다. 로그인하면 보던 화면으로 돌아갑니다.</p>}
      <LoginForm next={safeNext(next)} />
    </>
  );
}
