"use client";

import { useEffect, useState } from "react";
import { won } from "@/components/book-card";
import { BookSearch, ChosenBook } from "@/components/book-search";
import type { BuybackQuote, FoundBook } from "@/lib/api";
import { grades } from "@/lib/labels";
import { getJson } from "@/lib/post";

const gradeKeys = ["BEST", "GOOD", "FAIR"] as const;

const reasons = {
  NO_PRICE: "지금은 북네스트가 사들이지 않는 도서입니다.",
  ENOUGH_STOCK: "이 도서는 판매 중인 직매입 중고가 충분해서 지금은 사들이지 않습니다.",
};

// 팔 도서를 고르면 등급별 예상 매입가를 보여준다.
export function FindQuote() {
  const [book, setBook] = useState<FoundBook>();
  if (!book) return <BookSearch label="팔 도서 찾기 (ISBN 또는 제목)" onSelect={setBook} />;
  return (
    <>
      <ChosenBook book={book} onReset={() => setBook(undefined)} />
      <Prices key={book.isbn} isbn={book.isbn} />
    </>
  );
}

function Prices({ isbn }: { isbn: string }) {
  const [quote, setQuote] = useState<BuybackQuote>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    let ignore = false;
    void getJson<BuybackQuote>(`/api/buyback-quotes?${new URLSearchParams({ isbn })}`).then((result) => {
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
        <>
          <dl className="divide-y divide-neutral-200 border-y border-neutral-200">
            {gradeKeys.map((grade) => {
              const price = quote.prices[grade];
              return (
                <div key={grade} className="flex justify-between gap-4 py-3">
                  <dt>{grades[grade]}</dt>
                  <dd className={price === null ? "text-neutral-600" : "font-bold"}>{price === null ? "매입 불가" : won(price)}</dd>
                </div>
              );
            })}
          </dl>
          <p className="mt-3 text-sm break-keep text-neutral-600">실제 매입가는 책을 받아 검수한 등급에 따라 정해집니다.</p>
        </>
      )}
    </section>
  );
}
