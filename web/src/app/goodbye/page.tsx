import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "탈퇴 완료 | 북네스트" };

export default function GoodbyePage() {
  return (
    <main className="mx-auto max-w-lg px-6 py-12">
      <h1 className="mb-4 text-2xl font-bold">탈퇴를 마쳤습니다</h1>
      <p>그동안 북네스트를 이용해 주셔서 감사합니다.</p>
      <Link href="/" className="mt-6 inline-block font-medium text-green-700 underline">
        처음 화면으로
      </Link>
    </main>
  );
}
