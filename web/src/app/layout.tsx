import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "북네스트",
  description: "새 책과 중고 책을 한곳에서 비교하고 거래하는 온라인 서점",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
