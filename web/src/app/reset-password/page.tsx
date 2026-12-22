import type { Metadata } from "next";
import { ResetPassword } from "./reset-password";

export const metadata: Metadata = { title: "비밀번호 재설정 | 북네스트" };

export default function ResetPasswordPage() {
  return (
    <main className="mx-auto max-w-lg px-6 py-12">
      <h1 className="mb-8 text-2xl font-bold">비밀번호 재설정</h1>
      <ResetPassword />
    </main>
  );
}
