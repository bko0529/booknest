"use client";

import { useEffect, useState } from "react";
import { won } from "@/components/book-card";
import { BookSearch, ChosenBook } from "@/components/book-search";
import type { BuybackQuote, Chosen, FoundBook } from "@/lib/api";
import { gradeGuides, grades } from "@/lib/labels";
import { getJson } from "@/lib/post";

const gradeKeys = ["BEST", "GOOD", "FAIR"] as const;
export type Grade = (typeof gradeKeys)[number];

const reasons = {
  NO_PRICE: "지금은 북네스트가 사들이지 않는 도서입니다.",
  ENOUGH_STOCK: "이 도서는 판매 중인 직매입 중고가 충분해서 지금은 사들이지 않습니다.",
};

export const fetchQuote = (isbn: string) => getJson<BuybackQuote>(`/api/buyback-quotes?${new URLSearchParams({ isbn })}`);

type AddProps = { initialGrade?: Grade; full: boolean; onAdd: (grade: Grade, price: number) => void };
type Props = { initial?: Chosen; full: boolean; onAdd: (book: FoundBook, grade: Grade, price: number) => void };

// 팔 도서를 고르면 등급별 예상 매입가를 보여주고, 등급을 골라 신청 목록에 담는다.
export function FindQuote({ initial, full, onAdd }: Props) {
  const [book, setBook] = useState(initial?.book);
  if (!book) return <BookSearch label="팔 도서 찾기 (ISBN 또는 제목)" onSelect={setBook} />;
  return (
    <>
      <ChosenBook book={book} onReset={() => setBook(undefined)} />
      <Prices
        key={book.isbn}
        isbn={book.isbn}
        initialGrade={book.isbn === initial?.book.isbn ? initial.grade : undefined}
        full={full}
        onAdd={(grade, price) => {
          onAdd(book, grade, price);
          setBook(undefined);
        }}
      />
    </>
  );
}

function Prices({ isbn, ...props }: AddProps & { isbn: string }) {
  const [quote, setQuote] = useState<BuybackQuote>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    let ignore = false;
    void fetchQuote(isbn).then((result) => {
      if (ignore) return;
      if (result.ok) setQuote(result.data);
      else setError(result.error.message);
    });
    return () => {
      ignore = true;
    };
  }, [isbn]);

  return (
    <section aria-live="polite">
      <h2 className="mb-3 text-lg font-bold">예상 매입가</h2>
      {error ? (
        <p className="text-red-700">{error}</p>
      ) : !quote ? (
        <p className="text-neutral-600">불러오는 중...</p>
      ) : quote.unavailable ? (
        <p className="break-keep">
          <strong className="text-red-700">매입 불가</strong> {reasons[quote.unavailable]}
        </p>
      ) : (
        <GradeChoice prices={quote.prices} {...props} />
      )}
    </section>
  );
}

function GradeChoice({ prices, initialGrade, full, onAdd }: AddProps & { prices: BuybackQuote["prices"] }) {
  // 고른 등급을 매입하지 않으면 다시 고르게 한다.
  const [grade, setGrade] = useState(initialGrade && prices[initialGrade] !== null ? initialGrade : undefined);
  const price = grade && prices[grade];
  return (
    <>
      <fieldset>
        <legend className="mb-2 text-sm">내 책의 상태에 맞는 등급을 골라 주세요.</legend>
        <div className="divide-y divide-neutral-200 border-y border-neutral-200">
          {gradeKeys.map((key) => (
            <label key={key} className="flex items-start gap-3 py-3 has-disabled:text-neutral-500">
              <input
                type="radio"
                name="grade"
                value={key}
                checked={grade === key}
                disabled={prices[key] === null}
                onChange={() => setGrade(key)}
                className="mt-1.5"
              />
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{grades[key]}</span>
                <span className="block text-sm break-keep text-neutral-600">{gradeGuides[key]}</span>
              </span>
              <span className="shrink-0 font-bold">{prices[key] === null ? "매입 불가" : won(prices[key])}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <p className="mt-3 text-sm break-keep text-neutral-600">
        물에 젖었거나, 페이지가 찢어지거나 빠졌거나, 필기가 전체의 10%를 넘는 책은 사들이지 않습니다. 실제 매입가는 책을 받아 검수한
        등급에 따라 정해집니다.
      </p>
      <button
        type="button"
        disabled={!price || full}
        onClick={() => grade && price && onAdd(grade, price)}
        className="mt-4 w-full rounded-md border border-green-700 px-4 py-3 font-medium text-green-700 hover:bg-green-50 disabled:opacity-60"
      >
        신청 목록에 담기
      </button>
      {full && <p className="mt-2 text-sm text-neutral-600">한 번에 30권까지 신청할 수 있습니다.</p>}
    </>
  );
}
