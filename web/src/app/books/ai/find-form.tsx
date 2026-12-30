"use client";

import Link from "next/link";
import { type FormEvent, useState } from "react";
import { won } from "@/components/book-card";
import { BookCover } from "@/components/book-cover";
import { ErrorText, Field, TextArea } from "@/components/field";
import { useAi } from "@/components/use-ai";
import { postJson } from "@/lib/post";

const MAX_WISH = 200;
const MAX_BUDGET = 10_000_000;

type Recommended = {
  id: number;
  title: string;
  author: string;
  publisher: string;
  coverUrl: string | null;
  lowestPrice: number;
  reason: string;
};
type Errors = { wish?: string; budget?: string };

export function FindForm() {
  const [wish, setWish] = useState("");
  const [budget, setBudget] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [books, setBooks] = useState<Recommended[]>();
  const { ask, pending, disabled, error, consent } = useAi();

  // 서버도 같은 규칙으로 다시 검사한다.
  function submit(event: FormEvent) {
    event.preventDefault();
    const amount = budget.trim();
    const found: Errors = {};
    if (!wish.trim()) found.wish = "읽고 싶은 상황이나 취향을 적어 주세요.";
    if (!/^[1-9]\d*$/.test(amount) || Number(amount) > MAX_BUDGET) found.budget = "한 권의 예산을 숫자로 입력해 주세요.";
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setBooks(undefined);
    void ask(
      () => postJson<{ books: Recommended[] }>("/api/book-recommendations", { wish: wish.trim(), budget: Number(amount) }),
      (data) => setBooks(data.books),
    );
  }

  return (
    <>
      <form method="post" onSubmit={submit} noValidate className="space-y-5">
        <TextArea
          name="wish"
          label="어떤 책을 읽고 싶나요?"
          value={wish}
          error={errors.wish}
          hint={`예: 잠들기 전에 읽을 따뜻한 소설. ${wish.length} / ${MAX_WISH}자`}
          rows={4}
          maxLength={MAX_WISH}
          onChange={(_name, value) => {
            setWish(value);
            setErrors((before) => ({ ...before, wish: undefined }));
          }}
        />
        <Field
          name="budget"
          label="한 권의 예산 (원)"
          value={budget}
          error={errors.budget}
          hint="배송비를 뺀 책값입니다."
          inputMode="numeric"
          autoComplete="off"
          maxLength={8}
          onChange={(_name, value) => {
            setBudget(value);
            setErrors((before) => ({ ...before, budget: undefined }));
          }}
        />
        <button
          type="submit"
          disabled={disabled}
          className="w-full rounded-md bg-green-700 px-4 py-2 font-medium text-white hover:bg-green-800 disabled:opacity-60"
        >
          {pending ? "책을 고르는 중..." : "책 추천받기"}
        </button>
      </form>
      {consent}
      <ErrorText>{error}</ErrorText>
      {error && <SearchLink>도서 검색으로 찾기</SearchLink>}
      <section aria-live="polite" className="mt-10">
        {books?.length === 0 && (
          <>
            <p className="break-keep">알맞은 책이 없습니다. 예산이나 취향을 바꾸거나 직접 검색해 보세요.</p>
            <SearchLink>도서 검색으로 찾기</SearchLink>
          </>
        )}
        {books && books.length > 0 && (
          <>
            <h2 className="mb-2 text-lg font-bold">추천 책 {books.length}권</h2>
            <p className="mb-4 text-sm break-keep text-neutral-600">
              AI가 만든 추천입니다. 추천 이유가 실제 내용과 다를 수 있으니 도서 상세를 확인해 주세요.
            </p>
            <ol className="divide-y divide-neutral-200 border-y border-neutral-200">
              {books.map((book) => (
                <li key={book.id} className="relative flex gap-3 py-4 text-sm hover:bg-green-50">
                  <div className="w-16 shrink-0">
                    <BookCover url={book.coverUrl} />
                  </div>
                  <div className="min-w-0">
                    <Link href={`/books/${book.id}`} className="text-base font-medium break-words after:absolute after:inset-0">
                      {book.title}
                    </Link>
                    <p className="break-words text-neutral-600">
                      {book.author} · {book.publisher}
                    </p>
                    <p className="font-medium">{won(book.lowestPrice)}부터</p>
                    <p className="mt-1 break-words">{book.reason}</p>
                  </div>
                </li>
              ))}
            </ol>
          </>
        )}
      </section>
    </>
  );
}

const SearchLink = ({ children }: { children: string }) => (
  <Link href="/books" className="mt-3 inline-block font-medium text-green-700 underline">
    {children}
  </Link>
);
