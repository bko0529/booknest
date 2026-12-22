import type { Metadata } from "next";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "로그인 | 북네스트" };

export default function LoginPage() {
  return (
    <main className="mx-auto max-w-lg px-6 py-12">
      <h1 className="mb-8 text-2xl font-bold">로그인</h1>
      <LoginForm />
    </main>
  );
}
