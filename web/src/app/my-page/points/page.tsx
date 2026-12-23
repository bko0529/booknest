import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { won } from "@/components/book-card";
import { Pagination } from "@/components/pagination";
import { getPointHistories } from "@/lib/api";
import { formatDate } from "@/lib/format-date";
import { pointReasons } from "@/lib/labels";

export const metadata: Metadata = { title: "적립금 내역 | 북네스트" };

type Props = PageProps<"/my-page/points">;

export default function PointsPage({ searchParams }: Props) {
  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <h1 className="mb-8 text-2xl font-bold">적립금 내역</h1>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <Points searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Points({ searchParams }: { searchParams: Props["searchParams"] }) {
  const params = await searchParams;
  const requested = typeof params.page === "string" ? params.page : "1";
  const { balance, histories, total, page, pageSize } = await getPointHistories(requested, "/my-page/points");
  return (
    <>
      <p className="text-neutral-600">보유 적립금</p>
      <p className="text-2xl font-bold">{won(balance)}</p>
      <p className="mt-2 mb-8 text-sm break-keep text-neutral-600">
        새 책과 직매입 중고는 구매확정하면 상품 금액에서 사용한 적립금을 뺀 금액의 3%를 적립합니다.
      </p>
      {histories.length === 0 ? (
        <p>{total === 0 ? "적립금 내역이 없습니다." : "이 페이지에는 내역이 없습니다."}</p>
      ) : (
        <ul className="divide-y divide-neutral-200 border-y border-neutral-200">
          {histories.map((history) => (
            <li key={history.id} className="flex justify-between gap-4 py-3">
              <div className="min-w-0">
                <p className="font-medium">{pointReasons[history.reason]}</p>
                <p className="text-sm text-neutral-600">{formatDate(history.createdAt)}</p>
                {history.orderId !== null && (
                  <Link href={`/my-page/orders/${history.orderId}`} className="text-sm break-words underline">
                    주문번호 {history.orderNo}
                  </Link>
                )}
              </div>
              <p className={`shrink-0 font-bold ${history.amount > 0 ? "text-green-700" : ""}`}>
                {history.amount > 0 && "+"}
                {won(history.amount)}
              </p>
            </li>
          ))}
        </ul>
      )}
      <Pagination page={page} pageSize={pageSize} total={total} href={(value) => `/my-page/points?page=${value}`} />
    </>
  );
}
