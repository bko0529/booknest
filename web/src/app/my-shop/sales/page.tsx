import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { won } from "@/components/book-card";
import { BookCover } from "@/components/book-cover";
import { Pagination } from "@/components/pagination";
import { getSales, type Sale } from "@/lib/api";
import { formatDate } from "@/lib/format-date";
import { grades, tradeStatuses } from "@/lib/labels";

export const metadata: Metadata = { title: "판매 내역 | 북네스트" };

type Props = PageProps<"/my-shop/sales">;

export default function SalesPage({ searchParams }: Props) {
  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <Link href="/my-shop" className="text-sm font-medium text-green-700 underline">
        내 상점
      </Link>
      <h1 className="mt-2 mb-8 text-2xl font-bold">판매 내역</h1>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <Sales searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Sales({ searchParams }: { searchParams: Props["searchParams"] }) {
  const params = await searchParams;
  const requested = typeof params.page === "string" ? params.page : "1";
  const { sales, total, page, pageSize } = await getSales(requested, "/my-shop/sales");
  if (total === 0) return <p>판매한 상품이 없습니다.</p>;
  return (
    <>
      {sales.length === 0 && <p>이 페이지에는 내역이 없습니다.</p>}
      <ul className="divide-y divide-neutral-200 border-y border-neutral-200">
        {sales.map((sale) => (
          <SaleRow key={sale.id} sale={sale} />
        ))}
      </ul>
      <Pagination page={page} pageSize={pageSize} total={total} href={(value) => `/my-shop/sales?page=${value}`} />
    </>
  );
}

const SaleRow = ({ sale }: { sale: Sale }) => (
  <li className="flex gap-3 py-4 text-sm">
    <div className="w-16 shrink-0">
      <BookCover url={sale.coverUrl} />
    </div>
    <div className="min-w-0 flex-1">
      <p className="font-bold text-green-700">{tradeStatuses[sale.status]}</p>
      <p className="font-medium break-words">{sale.title}</p>
      <p className="break-keep text-neutral-600">
        등급 {grades[sale.grade]} · {formatDate(sale.orderedAt)} 주문
      </p>
      <p className="break-words text-neutral-600">주문번호 {sale.orderNo}</p>
      {sale.carrier && (
        <p className="break-words text-neutral-600">
          {sale.carrier} {sale.trackingNo}
        </p>
      )}
      {sale.disputeId !== null && (
        <Link
          href={`/disputes/${sale.disputeId}`}
          aria-label={`${sale.title} 분쟁 내용 보기`}
          className="mt-1 inline-block underline"
        >
          분쟁 내용 보기
        </Link>
      )}
    </div>
    <p className="shrink-0 font-bold">{won(sale.saleAmount)}</p>
  </li>
);
