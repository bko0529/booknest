import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { Suspense } from "react";
import { getAdminBooks, requireAdmin } from "@/lib/api";
import { BookTable } from "./book-table";

export const metadata: Metadata = { title: "도서 목록 | 북네스트" };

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
  const requested = Number(params.page);
  const { books, total, page, pageSize } = await getAdminBooks(
    query,
    Number.isInteger(requested) && requested > 0 ? requested : 1,
  );
  const lastPage = Math.max(1, Math.ceil(total / pageSize));
  const pageHref = (value: number) => ({ pathname: "/admin/books", query: { ...(query && { query }), page: value } });

  return (
    <>
      <Form action="/admin/books" role="search" className="mb-6 flex gap-2">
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
      {books.length > 0 ? (
        // 검색어나 페이지가 바뀌면 선택을 비운다.
        <BookTable key={`${query}/${page}`} books={books} total={total} />
      ) : (
        <p className="py-8 text-neutral-600">
          {page > lastPage ? "이 페이지에는 도서가 없습니다." : query ? "검색 결과가 없습니다." : "등록한 도서가 없습니다."}
        </p>
      )}
      <nav aria-label="페이지" className="mt-6 flex items-center justify-center gap-6 text-sm">
        {page > 1 && (
          <Link href={pageHref(Math.min(page - 1, lastPage))} className="underline">
            이전
          </Link>
        )}
        <span>
          {page} / {lastPage}
        </span>
        {page < lastPage && (
          <Link href={pageHref(page + 1)} className="underline">
            다음
          </Link>
        )}
      </nav>
    </>
  );
}
