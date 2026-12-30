import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BookCover } from "@/components/book-cover";
import { Pagination } from "@/components/pagination";
import { getConfirmedBooks } from "@/lib/api";
import { AddButtons } from "./add-buttons";
import { FindBook } from "./find-book";

export const metadata: Metadata = { title: "책 담기 | 북네스트" };

type Props = PageProps<"/my-page/bookshelf/new">;
const path = "/my-page/bookshelf/new";

export default function AddBookPage({ searchParams }: Props) {
  return (
    <main className="mx-auto max-w-2xl px-6 py-12">
      <p className="mb-4 text-sm">
        <Link href="/my-page/bookshelf" className="underline">
          내 책장
        </Link>
      </p>
      <h1 className="mb-8 text-2xl font-bold">책 담기</h1>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <Content searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Content({ searchParams }: Pick<Props, "searchParams">) {
  const params = await searchParams;
  const { books, total, page, pageSize } = await getConfirmedBooks(typeof params.page === "string" ? params.page : "1", path);
  return (
    <>
      <FindBook />
      <section className="mt-12">
        <h2 className="mb-3 text-lg font-bold">구매확정한 책에서 고르기</h2>
        {books.length === 0 ? (
          <p className="text-sm">{total === 0 ? "아직 담지 않은 구매확정 도서가 없습니다." : "이 페이지에는 책이 없습니다."}</p>
        ) : (
          <ul className="divide-y divide-neutral-200 border-y border-neutral-200">
            {books.map((book) => (
              <li key={book.bookId} className="flex gap-3 py-4 text-sm">
                <div className="w-16 shrink-0">
                  <BookCover url={book.coverUrl} />
                </div>
                <div className="min-w-0">
                  <p className="text-base font-medium break-words">{book.title}</p>
                  <p className="mb-2 break-words text-neutral-600">{book.author}</p>
                  <AddButtons isbn={book.isbn} title={book.title} />
                </div>
              </li>
            ))}
          </ul>
        )}
        <Pagination page={page} pageSize={pageSize} total={total} href={(value) => `${path}?page=${value}`} />
      </section>
    </>
  );
}
