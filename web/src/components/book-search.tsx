"use client";

import { type FormEvent, useState } from "react";
import type { FoundBook } from "@/lib/api";
import { getJson } from "@/lib/post";
import { useReady } from "@/lib/use-ready";
import { won } from "./book-card";
import { BookCover } from "./book-cover";
import { ErrorText, Field } from "./field";

// 고른 도서. 다른 도서를 다시 고를 수 있다.
export function ChosenBook({ book, onReset }: { book: FoundBook; onReset: () => void }) {
  return (
    <div className="mb-8 flex gap-3">
      <div className="w-16 shrink-0">
        <BookCover url={book.coverUrl} />
      </div>
      <div className="min-w-0 flex-1 text-sm">
        <BookInfo book={book} />
        <button type="button" onClick={onReset} className="mt-1 font-medium text-green-700 underline">
          다른 도서 고르기
        </button>
      </div>
    </div>
  );
}

function BookInfo({ book }: { book: FoundBook }) {
  return (
    <>
      <span className="block text-base font-medium break-words">{book.title}</span>
      <span className="block break-words text-neutral-600">
        {book.author} · {book.publisher}
      </span>
      <span className="block text-neutral-600">정가 {won(book.listPrice)}</span>
    </>
  );
}

type SearchProps = { label: string; onSelect: (book: FoundBook) => void };

// ISBN이나 제목으로 도서를 찾아 하나를 고른다. 지금 팔지 않는 도서도 나온다.
export function BookSearch({ label, onSelect }: SearchProps) {
  const ready = useReady();
  const [query, setQuery] = useState("");
  const [books, setBooks] = useState<FoundBook[]>();
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  async function search(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setBooks(undefined);
    if (!query.trim()) return setError("ISBN이나 제목을 입력해 주세요.");
    setError(undefined);
    setPending(true);
    const result = await getJson<{ books: FoundBook[] }>(`/api/book-lookups?${new URLSearchParams({ query })}`);
    setPending(false);
    if (result.ok) setBooks(result.data.books);
    else setError(result.error.message);
  }

  return (
    <>
      <form method="post" onSubmit={search} noValidate className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <Field
            name="bookQuery"
            label={label}
            value={query}
            maxLength={100}
            autoComplete="off"
            onChange={(_name, value) => setQuery(value)}
          />
        </div>
        <button
          type="submit"
          disabled={!ready || pending}
          className="shrink-0 rounded-md border border-green-700 px-4 py-2 font-medium text-green-700 hover:bg-green-50 disabled:opacity-60"
        >
          {pending ? "찾는 중..." : "찾기"}
        </button>
      </form>
      <p className="mt-2 mb-4 text-sm break-keep text-neutral-600">
        ISBN은 책 뒤표지 바코드 아래의 숫자 13자리입니다. 제목으로 나오지 않으면 ISBN으로 찾아 주세요.
      </p>
      <ErrorText>{error}</ErrorText>
      <div role="status">
        {books?.length === 0 && <p className="text-sm">찾는 도서가 없습니다. ISBN 13자리로 다시 찾아 주세요.</p>}
      </div>
      {books && books.length > 0 && (
        <ul className="divide-y divide-neutral-200 rounded-md border border-neutral-300 text-sm">
          {books.map((book) => (
            <li key={book.isbn}>
              <button type="button" onClick={() => onSelect(book)} className="flex w-full gap-3 p-3 text-left hover:bg-green-50">
                <span className="w-16 shrink-0">
                  <BookCover url={book.coverUrl} />
                </span>
                <span className="min-w-0">
                  <BookInfo book={book} />
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
