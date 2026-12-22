import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { Suspense } from "react";
import { getAdminBooks, requireAdmin, type StockLevel } from "@/lib/api";
import { BookTable } from "./book-table";

export const metadata: Metadata = { title: "도서 목록 | 북네스트" };

const filters: { stock?: StockLevel; label: string }[] = [
  { label: "전체" },
  { stock: "SOLD_OUT", label: "품절" },
  { stock: "LOW", label: "재고 부족 (5권 이하)" },
];

type SearchParams = PageProps<"/admin/books">["searchParams"];

export default function AdminBooksPage({ searchParams }: PageProps<"/admin/books">) {
  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <h1 className="mb-8 text-2xl font-bold">도서 목록</h1>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <Books searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Books({ searchParams }: { searchParams: SearchParams }) {
  await requireAdmin();
  const params = await searchParams;
  const query = typeof params.query === "string" ? params.query.trim().slice(0, 100) : "";
  const stock = filters.find((filter) => filter.stock && filter.stock === params.stock)?.stock;
  const requested = Number(params.page);
  const { books, total, page, pageSize } = await getAdminBooks(
    query,
    stock,
    Number.isInteger(requested) && requested > 0 ? requested : 1,
  );
  const lastPage = Math.max(1, Math.ceil(total / pageSize));
  const href = (level: StockLevel | undefined, value: number) => ({
    pathname: "/admin/books",
    query: { ...(query && { query }), ...(level && { stock: level }), ...(value > 1 && { page: value }) },
  });

  return (
    <>
      <Form action="/admin/books" role="search" className="mb-4 flex gap-2">
        {stock && <input type="hidden" name="stock" value={stock} />}
        <input
          key={query}
          name="query"
          type="search"
          defaultValue={query}
          maxLength={100}
          aria-label="도서 검색"
          placeholder="제목, 저자, 출판사, ISBN"
          className="min-w-0 flex-1 rounded-md border border-neutral-300 px-3 py-2"
        />
        <button type="submit" className="rounded-md border border-green-700 px-4 py-2 font-medium text-green-700 hover:bg-green-50">
          검색
        </button>
      </Form>
      <nav aria-label="재고 상태" className="mb-6 flex flex-wrap gap-4 text-sm">
        {filters.map((filter) => (
          <Link
            key={filter.label}
            href={href(filter.stock, 1)}
            aria-current={filter.stock === stock ? "page" : undefined}
            className="text-neutral-600 hover:underline aria-[current=page]:font-bold aria-[current=page]:text-green-700"
          >
            {filter.label}
          </Link>
        ))}
      </nav>
      {books.length > 0 ? (
        // 검색어, 재고 상태, 페이지가 바뀌면 선택을 비운다.
        <BookTable key={`${query}/${stock}/${page}`} books={books} total={total} />
      ) : (
        <p className="py-8 text-neutral-600">
          {page > lastPage ? "이 페이지에는 도서가 없습니다." : query || stock ? "조건에 맞는 도서가 없습니다." : "등록한 도서가 없습니다."}
        </p>
      )}
      <nav aria-label="페이지" className="mt-6 flex items-center justify-center gap-6 text-sm">
        {page > 1 && (
          <Link href={href(stock, Math.min(page - 1, lastPage))} className="underline">
            이전
          </Link>
        )}
        <span>
          {page} / {lastPage}
        </span>
        {page < lastPage && (
          <Link href={href(stock, page + 1)} className="underline">
            다음
          </Link>
        )}
      </nav>
    </>
  );
}
