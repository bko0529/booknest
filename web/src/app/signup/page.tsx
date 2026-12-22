import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { getTerms } from "@/lib/api";
import { SignupForm } from "./signup-form";

export const metadata: Metadata = { title: "회원가입 | 북네스트" };

async function SignupSection() {
  await connection();
  const terms = await getTerms();
  return terms ? (
    <SignupForm terms={terms} />
  ) : (
    <p className="text-red-700">약관을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.</p>
  );
}

export default function SignupPage() {
  return (
    <main className="mx-auto max-w-lg px-6 py-12">
      <h1 className="mb-8 text-2xl font-bold">회원가입</h1>
      <Suspense fallback={<p>약관을 불러오는 중...</p>}>
        <SignupSection />
      </Suspense>
    </main>
  );
}
