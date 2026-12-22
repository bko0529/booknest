import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Card, Prices } from "@/components/book-card";
import { getCategories, type SearchedBook, searchBooks } from "@/lib/api";
import { SearchForm } from "./search-form";

export const metadata: Metadata = { title: "도서 검색 | 북네스트" };

type SearchParams = PageProps<"/books">["searchParams"];

const names = [
  "query", "categoryId", "minPrice", "maxPrice", "types", "grades", "excludeSoldOut", "sort", "page",
];

export default function BooksPage({ searchParams }: PageProps<"/books">) {
  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <h1 className="mb-6 text-2xl font-bold">도서 검색</h1>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <Search searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

// 주소에서 검색에 쓰는 값만 꺼낸다. 비워 둔 칸은 뺀다.
async function readParams(searchParams: SearchParams): Promise<URLSearchParams> {
  const all = await searchParams;
  const params = new URLSearchParams();
  for (const name of names) {
    for (const value of [all[name] ?? []].flat()) if (value.trim()) params.append(name, value);
  }
  return params;
}

async function Search({ searchParams }: { searchParams: SearchParams }) {
  const params = await readParams(searchParams);
  const [categories, result] = await Promise.all([getCategories(), searchBooks(params)]);
  return (
    <>
      {/* 주소가 바뀌면 입력칸도 새 조건으로 다시 그린다. */}
      <SearchForm key={params.toString()} params={params} categories={categories} />
      {"message" in result ? (
        <p role="alert" className="text-red-700">
          {result.message}
        </p>
      ) : (
        <Results {...result} params={params} />
      )}
    </>
  );
}

type ResultsProps = { books: SearchedBook[]; total: number; page: number; pageSize: number; params: URLSearchParams };

function Results({ books, total, page, pageSize, params }: ResultsProps) {
  const lastPage = Math.max(1, Math.ceil(total / pageSize));
  const href = (value: number) => {
    const next = new URLSearchParams(params);
    next.set("page", value.toString());
    return `/books?${next}` as const;
  };
  return (
    <>
      <p role="status" className="mb-6 text-sm text-neutral-600">
        검색 결과 {total.toLocaleString("ko-KR")}권
      </p>
      {books.length > 0 ? (
        <ol className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-4">
          {books.map((book) => (
            <Card key={book.id} bookId={book.id} title={book.title} author={`${book.author} · ${book.publisher}`} coverUrl={book.coverUrl}>
              <Prices book={book} />
              <p className="text-neutral-600">
                직매입 {book.buybackCount} · 회원 {book.memberCount}
              </p>
              <p className="text-neutral-600">
                {book.reviewCount > 0 ? `평점 ${book.ratingAvg.toFixed(1)} (${book.reviewCount})` : "평점 없음"}
              </p>
            </Card>
          ))}
        </ol>
      ) : (
        <p className="py-8">{total > 0 ? "이 페이지에는 도서가 없습니다." : "검색 결과가 없습니다."}</p>
      )}
      {(lastPage > 1 || page > 1) && (
        <nav aria-label="페이지" className="mt-10 flex items-center justify-center gap-6 text-sm">
          {page > 1 && (
            <Link href={href(Math.min(page - 1, lastPage))} className="underline">
              이전
            </Link>
          )}
          <span>
            {page} / {lastPage}
          </span>
          {page < lastPage && (
            <Link href={href(page + 1)} className="underline">
              다음
            </Link>
          )}
        </nav>
      )}
    </>
  );
}
