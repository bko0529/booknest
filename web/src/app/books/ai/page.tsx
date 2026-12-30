import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getMe } from "@/lib/api";
import { loginPath } from "@/lib/login-path";
import { FindForm } from "./find-form";

export const metadata: Metadata = { title: "AI로 책 찾기 | 북네스트" };

export default function AiBooksPage() {
  return (
    <main className="mx-auto max-w-2xl px-6 py-12">
      <p className="mb-4 text-sm">
        <Link href="/books" className="underline">
          도서 검색
        </Link>
      </p>
      <h1 className="mb-2 text-2xl font-bold">AI로 책 찾기</h1>
      <p className="mb-8 break-keep text-neutral-600">
        제목을 몰라도 괜찮습니다. 읽고 싶은 상황이나 취향을 적으면 북네스트에서 지금 파는 책 중에서 골라 드립니다.
      </p>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <Content />
      </Suspense>
    </main>
  );
}

async function Content() {
  if (!(await getMe())) redirect(loginPath("/books/ai"));
  return <FindForm />;
}
