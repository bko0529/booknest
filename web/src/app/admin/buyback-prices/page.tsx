import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { Suspense } from "react";
import { won } from "@/components/book-card";
import { Pagination } from "@/components/pagination";
import { getBuybackPrices, requireAdmin } from "@/lib/api";
import { grades } from "@/lib/labels";
import { FindBook } from "./find-book";

export const metadata: Metadata = { title: "매입가 설정 | 북네스트" };

type Props = PageProps<"/admin/buyback-prices">;

const gradeKeys = ["BEST", "GOOD", "FAIR"] as const;

export default function BuybackPricesPage({ searchParams }: Props) {
  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <h1 className="mb-8 text-2xl font-bold">매입가 설정</h1>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <Prices searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Prices({ searchParams }: { searchParams: Props["searchParams"] }) {
  await requireAdmin();
  const params = await searchParams;
  const query = typeof params.query === "string" ? params.query.trim().slice(0, 100) : "";
  const { books, total, page, pageSize } = await getBuybackPrices(query, typeof params.page === "string" ? params.page : "1");
  return (
    <>
      <FindBook />
      <h2 className="mt-12 mb-4 text-lg font-bold">매입가를 설정한 도서</h2>
      <Form action="/admin/buyback-prices" role="search" className="mb-4 flex gap-2">
        <input
          key={query}
          name="query"
          type="search"
          defaultValue={query}
          maxLength={100}
          aria-label="매입가를 설정한 도서 검색"
          placeholder="제목, 저자, 출판사, ISBN"
          className="min-w-0 flex-1 rounded-md border border-neutral-300 px-3 py-2"
        />
        <button type="submit" className="rounded-md border border-green-700 px-4 py-2 font-medium text-green-700 hover:bg-green-50">
          검색
        </button>
      </Form>
      <p className="mb-2 text-sm text-neutral-600">{total.toLocaleString("ko-KR")}권 (최근에 바꾼 도서 먼저)</p>
      {books.length > 0 ? (
        <ul className="divide-y divide-neutral-200 border-y border-neutral-200 text-sm">
          {books.map((book) => (
            <li key={book.isbn} className="flex items-start justify-between gap-4 py-4">
              <div className="min-w-0">
                <p className="text-base font-medium break-words">{book.title}</p>
                <p className="break-words text-neutral-600">
                  {book.author} · {book.publisher} · 정가 {won(book.listPrice)}
                </p>
                <p className="mt-1 flex flex-wrap gap-x-4">
                  {gradeKeys.map((grade) => {
                    const price = book.prices[grade];
                    return (
                      <span key={grade}>
                        {grades[grade]} {price === null ? "매입 안 함" : won(price)}
                      </span>
                    );
                  })}
                </p>
              </div>
              <Link
                href={`/admin/buyback-prices/${book.isbn}`}
                aria-label={`${book.title} 매입가 수정`}
                className="shrink-0 font-medium text-green-700 underline"
              >
                수정
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="py-8 text-neutral-600">
          {total > 0 ? "이 페이지에는 도서가 없습니다." : query ? "조건에 맞는 도서가 없습니다." : "매입가를 설정한 도서가 없습니다."}
        </p>
      )}
      <Pagination
        page={page}
        pageSize={pageSize}
        total={total}
        href={(value) => ({ pathname: "/admin/buyback-prices", query: { ...(query && { query }), page: value } })}
      />
    </>
  );
}
