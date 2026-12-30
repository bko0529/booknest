import Form from "next/form";
import Link from "next/link";
import { type ReactNode, Suspense } from "react";
import { Card, Prices, won } from "@/components/book-card";
import { SearchBox } from "@/components/search-box";
import { type BookCard, getFeaturedBooks, type UsedBookCard } from "@/lib/api";
import { grades, productTypes } from "@/lib/labels";

export default function Home() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <h1 className="text-3xl font-bold">북네스트</h1>
      <p className="mt-2 mb-6 text-neutral-600">새 책과 중고 책을 한곳에서</p>
      <Form action="/books" role="search">
        <SearchBox />
      </Form>
      <p className="mt-3 mb-12 text-sm">
        <Link href="/books/ai" className="font-medium text-green-700 underline">
          제목을 모르면 AI로 책 찾기
        </Link>
      </p>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <FeaturedBooks />
      </Suspense>
    </main>
  );
}

async function FeaturedBooks() {
  const { bestsellers, newReleases, usedBooks } = await getFeaturedBooks();
  return (
    <div className="space-y-12">
      <Shelf title="베스트셀러" empty="최근 30일 동안 판매된 책이 없습니다.">
        {bestsellers.map((book, index) => (
          <Book key={book.id} book={book} rank={index + 1} />
        ))}
      </Shelf>
      <Shelf title="신간" empty="등록된 새 책이 없습니다.">
        {newReleases.map((book) => (
          <Book key={book.id} book={book} />
        ))}
      </Shelf>
      <Shelf title="최근 등록된 중고" empty="판매 중인 중고 책이 없습니다.">
        {usedBooks.map((book) => (
          <UsedBook key={book.productId} book={book} />
        ))}
      </Shelf>
    </div>
  );
}

function Shelf({ title, empty, children }: { title: string; empty: string; children: ReactNode[] }) {
  return (
    <section>
      <h2 className="mb-4 text-xl font-bold">{title}</h2>
      {children.length > 0 ? (
        <ol className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-5">{children}</ol>
      ) : (
        <p className="text-neutral-600">{empty}</p>
      )}
    </section>
  );
}

function Book({ book, rank }: { book: BookCard; rank?: number }) {
  return (
    <Card bookId={book.id} title={book.title} author={book.author} coverUrl={book.coverUrl} rank={rank}>
      <Prices book={book} />
    </Card>
  );
}

function UsedBook({ book }: { book: UsedBookCard }) {
  return (
    <Card bookId={book.bookId} title={book.title} author={book.author} coverUrl={book.coverUrl}>
      <p className="text-neutral-600">
        {productTypes[book.type]} · {grades[book.grade]}
      </p>
      <p className="font-medium">{won(book.price)}</p>
    </Card>
  );
}
