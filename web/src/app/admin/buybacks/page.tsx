import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { won } from "@/components/book-card";
import { Pagination } from "@/components/pagination";
import { type AdminBuybacks, getAdminBuybacks, requireAdmin } from "@/lib/api";
import { formatDate } from "@/lib/format-date";
import { buybackStatuses } from "@/lib/labels";

export const metadata: Metadata = { title: "매입 검수 | 북네스트" };

type Props = PageProps<"/admin/buybacks">;

export default function AdminBuybacksPage({ searchParams }: Props) {
  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <h1 className="mb-6 text-2xl font-bold">매입 검수</h1>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <Requests searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Requests({ searchParams }: { searchParams: Props["searchParams"] }) {
  await requireAdmin();
  const params = await searchParams;
  const { requests, total, page, pageSize } = await getAdminBuybacks(typeof params.page === "string" ? params.page : "1");
  return (
    <>
      <p className="mb-4 text-sm text-neutral-600">모두 {total.toLocaleString("ko-KR")}건 (검수할 신청 먼저)</p>
      <ul className="space-y-4">
        {requests.map((request) => (
          <RequestCard key={request.id} request={request} />
        ))}
      </ul>
      {requests.length === 0 && (
        <p className="py-8 text-neutral-600">{total > 0 ? "이 페이지에는 신청이 없습니다." : "매입 신청이 없습니다."}</p>
      )}
      <Pagination page={page} pageSize={pageSize} total={total} href={(value) => `/admin/buybacks?page=${value}`} />
    </>
  );
}

function RequestCard({ request }: { request: AdminBuybacks["requests"][number] }) {
  const { status } = request;
  return (
    <li className="rounded-md border border-neutral-300 p-5 text-sm">
      <div className="flex flex-wrap justify-between gap-x-4">
        <h2 className="text-base font-bold break-words">
          {request.firstTitle}
          {request.itemCount > 1 && ` 외 ${request.itemCount - 1}권`}
        </h2>
        <p className="font-bold text-green-700">{buybackStatuses[status]}</p>
      </div>
      <p className="mt-2 break-words">
        신청번호 {request.requestNo} · {request.nickname}님
      </p>
      <p>
        {formatDate(request.createdAt)} 신청 · 예상 매입가 {won(request.expectedAmount)}
        {request.finalAmount !== null && ` · 매입 금액 ${won(request.finalAmount)}`}
      </p>
      <Link
        href={`/admin/buybacks/${request.id}`}
        aria-label={`신청번호 ${request.requestNo} 보기`}
        className="mt-2 inline-block text-green-700 underline"
      >
        {status === "PICKED_UP" || status === "INSPECTING" ? "검수하기" : "자세히 보기"}
      </Link>
    </li>
  );
}
