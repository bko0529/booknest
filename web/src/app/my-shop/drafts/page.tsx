import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { won } from "@/components/book-card";
import { BookCover } from "@/components/book-cover";
import { getListingDrafts } from "@/lib/api";
import { AddBook } from "./add-book";
import { RemoveDraft } from "./remove-draft";
import { ShelfPhoto } from "./shelf-photo";

export const metadata: Metadata = { title: "여러 권 판매 준비 | 북네스트" };

export default function DraftsPage() {
  return (
    <main className="mx-auto max-w-2xl px-6 py-12">
      <p className="mb-4 text-sm">
        <Link href="/my-shop" className="underline">
          내 상점
        </Link>
      </p>
      <h1 className="mb-2 text-2xl font-bold">여러 권 판매 준비</h1>
      <p className="mb-8 break-keep text-neutral-600">
        팔 책을 목록에 모아 두고 한 권씩 판매 정보를 입력하세요. 판매 등록을 마친 책은 목록에서 빠집니다.
      </p>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <Content />
      </Suspense>
    </main>
  );
}

async function Content() {
  const books = await getListingDrafts("/my-shop/drafts");
  return (
    <>
      <section>
        <h2 className="mb-3 text-lg font-bold">책장 사진으로 찾기</h2>
        <ShelfPhoto />
      </section>
      <section className="mt-12">
        <h2 className="mb-3 text-lg font-bold">직접 찾아서 담기</h2>
        <AddBook />
      </section>
      <section className="mt-12">
        <h2 className="mb-3 text-lg font-bold">판매 준비 목록 {books.length.toLocaleString("ko-KR")}권</h2>
        {books.length === 0 ? (
          <p className="text-sm">아직 담은 책이 없습니다.</p>
        ) : (
          <ul className="divide-y divide-neutral-200 border-y border-neutral-200">
            {books.map((book) => (
              <li key={book.bookId} className="flex gap-3 py-4 text-sm">
                <div className="w-16 shrink-0">
                  <BookCover url={book.coverUrl} />
                </div>
                <div className="min-w-0">
                  <p className="text-base font-medium break-words">{book.title}</p>
                  <p className="break-words text-neutral-600">
                    {book.author} · {book.publisher}
                  </p>
                  <p className="text-neutral-600">정가 {won(book.listPrice)}</p>
                  <div className="mt-2 flex flex-wrap items-start gap-4">
                    <Link
                      href={`/my-shop/new?isbn=${book.isbn}`}
                      aria-label={`${book.title} 판매 정보 입력하기`}
                      className="font-medium text-green-700 underline"
                    >
                      판매 정보 입력하기
                    </Link>
                    <RemoveDraft bookId={book.bookId} title={book.title} />
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
