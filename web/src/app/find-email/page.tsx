import type { Metadata } from "next";
import { FindEmail } from "./find-email";

export const metadata: Metadata = { title: "아이디 찾기 | 북네스트" };

export default function FindEmailPage() {
  return (
    <main className="mx-auto max-w-lg px-6 py-12">
      <h1 className="mb-8 text-2xl font-bold">아이디 찾기</h1>
      <FindEmail />
    </main>
  );
}
