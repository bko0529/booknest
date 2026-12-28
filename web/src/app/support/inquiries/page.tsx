import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Pagination } from "@/components/pagination";
import { getMyInquiries } from "@/lib/api";
import { formatDate } from "@/lib/format-date";
import { inquiryStatuses, supportCategories } from "@/lib/labels";

export const metadata: Metadata = { title: "내 문의 내역 | 북네스트" };

type Props = PageProps<"/support/inquiries">;

export default function InquiriesPage({ searchParams }: Props) {
  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">내 문의 내역</h1>
        <Link href="/support/inquiries/new" className="rounded-md bg-green-700 px-4 py-2 font-medium text-white hover:bg-green-800">
          문의하기
        </Link>
      </div>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <Inquiries searchParams={searchParams} />
      </Suspense>
      <Link href="/support" className="mt-10 inline-block text-green-700 underline">
        고객센터로
      </Link>
    </main>
  );
}

async function Inquiries({ searchParams }: { searchParams: Props["searchParams"] }) {
  const params = await searchParams;
  const requested = typeof params.page === "string" ? params.page : "1";
  const { inquiries, total, page, pageSize } = await getMyInquiries(requested, "/support/inquiries");
  if (inquiries.length === 0) return <p>{total > 0 ? "이 페이지에는 문의가 없습니다." : "등록한 문의가 없습니다."}</p>;
  return (
    <>
      <ul className="divide-y divide-neutral-200 border-y border-neutral-200">
        {inquiries.map((inquiry) => (
          <li key={inquiry.id} className="py-4">
            <p className={`text-sm font-medium ${inquiry.status === "ANSWERED" ? "text-green-700" : "text-neutral-600"}`}>
              {inquiryStatuses[inquiry.status]}
            </p>
            <Link href={`/support/inquiries/${inquiry.id}`} className="font-bold break-words underline">
              {inquiry.title}
            </Link>
            <p className="text-sm text-neutral-600">
              {supportCategories[inquiry.category]} · {formatDate(inquiry.createdAt)}
            </p>
          </li>
        ))}
      </ul>
      <Pagination page={page} pageSize={pageSize} total={total} href={(value) => `/support/inquiries?page=${value}`} />
    </>
  );
}
