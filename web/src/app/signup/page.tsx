import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { getTerms } from "@/lib/api";
import { SignupForm } from "./signup-form";

export const metadata: Metadata = { title: "회원가입 | 북네스트" };

async function SignupSection() {
  await connection();
  return <SignupForm terms={await getTerms()} />;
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
