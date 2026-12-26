import Link from "next/link";
import type { ReactNode } from "react";
import type { BookCard } from "@/lib/api";
import { BookCover } from "./book-cover";

export const won = (value: number) => `${value.toLocaleString("ko-KR")}원`;

type CardProps = { bookId: number; title: string; author?: string; coverUrl: string | null; rank?: number; children: ReactNode };

// 메인 화면과 검색 결과에서 책 한 권을 보여주는 칸
export function Card({ bookId, title, author, coverUrl, rank, children }: CardProps) {
  return (
    <li className="group relative min-w-0 text-sm">
      <BookCover url={coverUrl} />
      <h3 className="mt-2 flex font-medium break-words">
        {rank && <span className="mr-1 shrink-0 text-green-700">{rank}</span>}
        {/* 링크를 칸 전체로 넓혀서 표지를 눌러도 열린다. */}
        <Link href={`/books/${bookId}`} className="min-w-0 group-hover:underline after:absolute after:inset-0">
          <span className="line-clamp-2">{title}</span>
        </Link>
      </h3>
      {author && <p className="truncate text-neutral-600">{author}</p>}
      {children}
    </li>
  );
}

export function Prices({ book }: { book: BookCard }) {
  return (
    <>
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
    </>
  );
}
