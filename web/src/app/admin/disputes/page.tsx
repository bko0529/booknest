import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { won } from "@/components/book-card";
import { Pagination } from "@/components/pagination";
import { type DisputeSummary, getDisputes, requireAdmin } from "@/lib/api";
import { formatDate } from "@/lib/format-date";
import { disputeReasons, disputeStatuses, grades } from "@/lib/labels";

export const metadata: Metadata = { title: "분쟁 관리 | 북네스트" };

type Props = PageProps<"/admin/disputes">;

export default function DisputesPage({ searchParams }: Props) {
  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <h1 className="mb-6 text-2xl font-bold">분쟁 관리</h1>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <Disputes searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Disputes({ searchParams }: { searchParams: Props["searchParams"] }) {
  await requireAdmin();
  const params = await searchParams;
  const { disputes, total, page, pageSize } = await getDisputes(typeof params.page === "string" ? params.page : "1");
  return (
    <>
      <p className="mb-4 text-sm text-neutral-600">모두 {total.toLocaleString("ko-KR")}건 (판정할 분쟁 먼저)</p>
      <ul className="space-y-4">
        {disputes.map((dispute) => (
          <DisputeCard key={dispute.id} dispute={dispute} />
        ))}
      </ul>
      {disputes.length === 0 && (
        <p className="py-8 text-neutral-600">{total > 0 ? "이 페이지에는 내역이 없습니다." : "신고된 분쟁이 없습니다."}</p>
      )}
      <Pagination page={page} pageSize={pageSize} total={total} href={(value) => `/admin/disputes?page=${value}`} />
    </>
  );
}

function DisputeCard({ dispute }: { dispute: DisputeSummary }) {
  const { status, replied } = dispute;
  return (
    <li className="rounded-md border border-neutral-300 p-5 text-sm">
      <div className="flex flex-wrap justify-between gap-x-4">
        <h2 className="text-base font-bold break-words">{dispute.title}</h2>
        <p className="font-bold text-green-700">{disputeStatuses[status]}</p>
      </div>
      <p className="text-neutral-600">
        등급 {grades[dispute.grade]} · {won(dispute.amount)}
      </p>
      <p className="mt-3 break-words">주문번호 {dispute.orderNo}</p>
      <p className="break-words">
        구매 {dispute.buyerNickname}님 · 판매 {dispute.sellerNickname}님
      </p>
      <p>
        분쟁 사유: {disputeReasons[dispute.reason]} ({formatDate(dispute.openedAt)} 신고)
      </p>
      {status !== "REPLY_WAIT" && !replied && <p className="font-medium text-red-700">소명 없음</p>}
      <Link
        href={`/admin/disputes/${dispute.id}`}
        aria-label={`${dispute.title} 분쟁 보기`}
        className="mt-2 inline-block text-green-700 underline"
      >
        {status === "JUDGE_WAIT" ? "판정하기" : "자세히 보기"}
      </Link>
    </li>
  );
}
