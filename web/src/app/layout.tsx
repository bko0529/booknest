import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "북네스트",
  description: "새 책과 중고 책을 한곳에서 비교하고 거래하는 온라인 서점",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko">
      <body>
        <header className="border-b border-neutral-200">
          <nav className="mx-auto flex max-w-3xl items-center justify-between px-6 py-4">
            <Link href="/" className="text-lg font-bold">
              북네스트
            </Link>
            <Link
              href="/signup"
              className="rounded-md bg-green-700 px-4 py-2 text-sm font-medium text-white hover:bg-green-800"
            >
              회원가입
            </Link>
          </nav>
        </header>
        {children}
      </body>
    </html>
  );
}
