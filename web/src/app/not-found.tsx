import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "페이지 없음 | 북네스트" };

// 없는 주소이거나, 지워졌거나 내 것이 아닌 내역일 때 보여준다.
export default function NotFound() {
  return (
    <main className="mx-auto max-w-lg px-6 py-12">
      <h1 className="mb-4 text-2xl font-bold">페이지를 찾을 수 없습니다</h1>
      <p>주소가 잘못되었거나 볼 수 없는 페이지입니다.</p>
      <Link href="/" className="mt-6 inline-block font-medium text-green-700 underline">
        처음 화면으로
      </Link>
    </main>
  );
}
