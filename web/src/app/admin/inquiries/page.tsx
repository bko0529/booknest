import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Pagination } from "@/components/pagination";
import { getAdminInquiries, type InquirySummary, requireAdmin, type SupportCategory } from "@/lib/api";
import { formatDate } from "@/lib/format-date";
import { inquiryStatuses, supportCategories } from "@/lib/labels";

export const metadata: Metadata = { title: "문의 관리 | 북네스트" };

type Props = PageProps<"/admin/inquiries">;
type Status = InquirySummary["status"];
type Filter = { category?: SupportCategory; status?: Status };

const categories = Object.keys(supportCategories) as SupportCategory[];
const statuses = Object.keys(inquiryStatuses) as Status[];

export default function AdminInquiriesPage({ searchParams }: Props) {
  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <h1 className="mb-8 text-2xl font-bold">문의 관리</h1>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <Inquiries searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

const href = ({ category, status }: Filter, page = 1) => ({
  pathname: "/admin/inquiries",
  query: { ...(category && { category }), ...(status && { status }), ...(page > 1 && { page }) },
});

function FilterLinks<Value extends string>(props: {
  label: string;
  labels: Record<Value, string>;
  values: Value[];
  selected?: Value;
  hrefOf: (value?: Value) => ReturnType<typeof href>;
}) {
  const { label, labels, values, selected, hrefOf } = props;
  return (
    <nav aria-label={label} className="mb-3 flex flex-wrap gap-x-4 gap-y-2 text-sm">
      {[undefined, ...values].map((value) => (
        <Link
          key={value ?? "ALL"}
          href={hrefOf(value)}
          aria-current={value === selected ? "page" : undefined}
          className="text-neutral-600 hover:underline aria-[current=page]:font-bold aria-[current=page]:text-green-700"
        >
          {value ? labels[value] : "전체"}
        </Link>
      ))}
    </nav>
  );
}

async function Inquiries({ searchParams }: { searchParams: Props["searchParams"] }) {
  await requireAdmin();
  const params = await searchParams;
  const category = categories.find((value) => value === params.category);
  const status = statuses.find((value) => value === params.status);
  const { inquiries, total, page, pageSize } = await getAdminInquiries({
    category,
    status,
    page: typeof params.page === "string" ? params.page : "1",
  });
  return (
    <>
      <FilterLinks
        label="처리 상태"
        labels={inquiryStatuses}
        values={statuses}
        selected={status}
        hrefOf={(value) => href({ category, status: value })}
      />
      <FilterLinks
        label="문의 유형"
        labels={supportCategories}
        values={categories}
        selected={category}
        hrefOf={(value) => href({ category: value, status })}
      />
      <p className="mt-6 mb-4 text-sm text-neutral-600">{total.toLocaleString("ko-KR")}건 (오래된 문의 먼저)</p>
      <ul className="divide-y divide-neutral-200 border-y border-neutral-200">
        {inquiries.map((inquiry) => (
          <li key={inquiry.id} className="py-4">
            <p className={`text-sm font-medium ${inquiry.status === "WAITING" ? "text-red-700" : "text-green-700"}`}>
              {inquiryStatuses[inquiry.status]}
            </p>
            <Link href={`/admin/inquiries/${inquiry.id}`} className="font-bold break-words underline">
              {inquiry.title}
            </Link>
            <p className="text-sm break-words text-neutral-600">
              {supportCategories[inquiry.category]} · {inquiry.nickname} · {formatDate(inquiry.createdAt)}
            </p>
          </li>
        ))}
      </ul>
      {inquiries.length === 0 && (
        <p className="py-8 text-neutral-600">{total > 0 ? "이 페이지에는 문의가 없습니다." : "조건에 맞는 문의가 없습니다."}</p>
      )}
      <Pagination page={page} pageSize={pageSize} total={total} href={(value) => href({ category, status }, value)} />
    </>
  );
}
