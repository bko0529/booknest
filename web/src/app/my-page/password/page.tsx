import type { Metadata } from "next";
import { Suspense } from "react";
import { requireMe } from "@/lib/api";
import { PasswordForm } from "./password-form";

export const metadata: Metadata = { title: "비밀번호 변경 | 북네스트" };

export default function PasswordPage() {
  return (
    <main className="mx-auto max-w-lg px-6 py-12">
      <h1 className="mb-8 text-2xl font-bold">비밀번호 변경</h1>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <LoggedIn />
      </Suspense>
    </main>
  );
}

async function LoggedIn() {
  await requireMe();
  return <PasswordForm />;
}
