import { type ReactNode, Suspense } from "react";
import { BookCover } from "@/components/book-cover";
import { type BookCard, getFeaturedBooks, type UsedBookCard } from "@/lib/api";

export default function Home() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <h1 className="text-3xl font-bold">북네스트</h1>
      <p className="mt-2 mb-10 text-neutral-600">새 책과 중고 책을 한곳에서</p>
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

const won = (value: number) => `${value.toLocaleString("ko-KR")}원`;

function Card({ title, author, coverUrl, rank, children }: {
  title: string;
  author: string;
  coverUrl: string | null;
  rank?: number;
  children: ReactNode;
}) {
  return (
    <li className="min-w-0 text-sm">
      <BookCover url={coverUrl} />
      <h3 className="mt-2 line-clamp-2 font-medium break-words">
        {rank && <span className="mr-1 text-green-700">{rank}</span>}
        {title}
      </h3>
      <p className="truncate text-neutral-600">{author}</p>
      {children}
    </li>
  );
}

function Book({ book, rank }: { book: BookCard; rank?: number }) {
  return (
    <Card title={book.title} author={book.author} coverUrl={book.coverUrl} rank={rank}>
      {book.newPrice !== null && (
        <p>
          새 책 <span className="font-medium">{won(book.newPrice)}</span>
          {book.newStatus === "SOLD_OUT" && <span className="ml-1 text-red-700">품절</span>}
        </p>
      )}
      {book.usedLowestPrice !== null && (
        <p>
          중고 <span className="font-medium">{won(book.usedLowestPrice)}</span>부터
        </p>
      )}
    </Card>
  );
}

const usedTypes = { BUYBACK: "직매입 중고", MEMBER: "회원 중고" };
const grades = { BEST: "최상", GOOD: "상", FAIR: "중" };

function UsedBook({ book }: { book: UsedBookCard }) {
  return (
    <Card title={book.title} author={book.author} coverUrl={book.coverUrl}>
      <p className="text-neutral-600">
        {usedTypes[book.type]} · {grades[book.grade]}
      </p>
      <p className="font-medium">{won(book.price)}</p>
    </Card>
  );
}
