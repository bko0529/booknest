import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { won } from "@/components/book-card";
import { Pagination } from "@/components/pagination";
import { getBuybacks } from "@/lib/api";
import { formatDate } from "@/lib/format-date";
import { buybackStatuses, payoutMethods } from "@/lib/labels";

export const metadata: Metadata = { title: "매입 신청 내역 | 북네스트" };

type Props = PageProps<"/my-page/buybacks">;

export default function BuybacksPage({ searchParams }: Props) {
  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <h1 className="mb-8 text-2xl font-bold">매입 신청 내역</h1>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <Buybacks searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Buybacks({ searchParams }: { searchParams: Props["searchParams"] }) {
  const params = await searchParams;
  const requested = typeof params.page === "string" ? params.page : "1";
  const { requests, total, page, pageSize } = await getBuybacks(requested, "/my-page/buybacks");
  if (total === 0) {
    return (
      <p>
        매입 신청 내역이 없습니다.{" "}
        <Link href="/buyback" className="text-green-700 underline">
          책 팔기
        </Link>
      </p>
    );
  }
  return (
    <>
      {requests.length === 0 && <p>이 페이지에는 신청이 없습니다.</p>}
      <ol className="divide-y divide-neutral-200 border-y border-neutral-200">
        {requests.map((request) => (
          <li key={request.id} className="flex items-start justify-between gap-4 py-4">
            <div className="min-w-0">
              <p className="font-medium text-green-700">{buybackStatuses[request.status]}</p>
              <p className="font-bold break-words">
                {request.firstTitle}
                {request.itemCount > 1 && ` 외 ${request.itemCount - 1}권`}
              </p>
              <p className="text-sm break-all text-neutral-600">
                {formatDate(request.createdAt)} · 신청번호 {request.requestNo}
              </p>
              <p className="text-sm">
                {request.finalAmount === null
                  ? `예상 매입가 ${won(request.expectedAmount)}`
                  : `매입 금액 ${won(request.finalAmount)}`}{" "}
                · {payoutMethods[request.payoutMethod]}
              </p>
            </div>
            <Link
              href={`/my-page/buybacks/${request.id}`}
              aria-label={`신청번호 ${request.requestNo} 상세 보기`}
              className="shrink-0 text-sm font-medium text-green-700 underline"
            >
              상세 보기
            </Link>
          </li>
        ))}
      </ol>
      <Pagination page={page} pageSize={pageSize} total={total} href={(value) => `/my-page/buybacks?page=${value}`} />
    </>
  );
}
