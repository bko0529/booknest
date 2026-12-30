"use client";

import type { Route } from "next";
import Link from "next/link";
import { type ReactNode, useEffect, useState } from "react";
import { won } from "@/components/book-card";
import { BookSearch, ChosenBook } from "@/components/book-search";
import type { Chosen, FoundBook, SellComparison } from "@/lib/api";
import { chosenPath } from "@/lib/chosen-path";
import { gradeGuides, grades } from "@/lib/labels";
import { getJson } from "@/lib/post";

const gradeKeys = ["BEST", "GOOD", "FAIR"] as const;
type Grade = (typeof gradeKeys)[number];

// initial: 주소로 받은 도서와 등급 (책장에서 올 때)
export function CompareForm({ initial }: { initial?: Chosen }) {
  const [book, setBook] = useState<FoundBook | undefined>(initial?.book);
  const [grade, setGrade] = useState<Grade | undefined>(initial?.grade);
  if (!book) return <BookSearch label="팔 도서 찾기 (ISBN 또는 제목)" onSelect={setBook} />;
  return (
    <>
      <ChosenBook
        book={book}
        onReset={() => {
          setBook(undefined);
          setGrade(undefined);
        }}
      />
      <fieldset className="mb-8">
        <legend className="mb-2 text-sm">내 책의 상태에 맞는 등급을 골라 주세요.</legend>
        <div className="divide-y divide-neutral-200 border-y border-neutral-200">
          {gradeKeys.map((key) => (
            <label key={key} className="flex items-start gap-3 py-3">
              <input type="radio" name="grade" value={key} checked={grade === key} onChange={() => setGrade(key)} className="mt-1.5" />
              <span className="min-w-0">
                <span className="block font-medium">{grades[key]}</span>
                <span className="block text-sm break-keep text-neutral-600">{gradeGuides[key]}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {grade && <Result key={`${book.isbn}-${grade}`} isbn={book.isbn} grade={grade} />}
    </>
  );
}

function Result({ isbn, grade }: { isbn: string; grade: Grade }) {
  const [found, setFound] = useState<SellComparison>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    let ignore = false;
    void getJson<SellComparison>(`/api/sell-comparisons?${new URLSearchParams({ isbn, grade })}`).then((result) => {
      if (ignore) return;
      if (result.ok) setFound(result.data);
      else setError(result.error.message);
    });
    return () => {
      ignore = true;
    };
  }, [isbn, grade]);

  return (
    <section aria-live="polite">
      <h2 className="mb-3 text-lg font-bold">받을 금액</h2>
      {error ? (
        <p className="text-red-700">{error}</p>
      ) : !found ? (
        <p className="text-neutral-600">불러오는 중...</p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <Booknest result={found.booknest} href={chosenPath("/buyback", { isbn, grade }) as Route} />
          <Member result={found.member} href={chosenPath("/my-shop/new", { isbn, grade }) as Route} />
        </div>
      )}
    </section>
  );
}

function Booknest({ result, href }: { result: SellComparison["booknest"]; href: Route }) {
  return (
    <Way title="북네스트에 팔 때" action={result.unavailable === null && <Go href={href}>매입 신청하기</Go>}>
      {result.unavailable !== null ? (
        <p className="break-keep">
          <strong className="text-red-700">매입 불가</strong>{" "}
          {result.unavailable === "NO_PRICE"
            ? "지금은 이 등급의 책을 사들이지 않습니다."
            : "판매 중인 직매입 중고가 충분해서 지금은 사들이지 않습니다."}
        </p>
      ) : (
        <>
          <Amount label="계좌로 받으면" value={result.cash} />
          <Amount label="적립금으로 받으면 (110%)" value={result.point} />
          <p className="text-sm break-keep text-neutral-600">예상 금액입니다. 책을 받아 검수한 등급에 따라 달라집니다.</p>
        </>
      )}
    </Way>
  );
}

function Member({ result, href }: { result: SellComparison["member"]; href: Route }) {
  return (
    <Way title="회원에게 팔 때" action={<Go href={href}>판매 등록하기</Go>}>
      {result === null ? (
        <p className="break-keep">최근 6개월 동안 이 등급으로 거래된 회원 중고가 없습니다.</p>
      ) : (
        <>
          <Amount label="수수료 10%를 빼면" value={result.amount} />
          <p className="text-sm break-keep text-neutral-600">
            최근 6개월 거래 {result.count.toLocaleString("ko-KR")}건의 평균 {won(result.averagePrice)}에서 수수료 {won(result.fee)}을 뺀
            금액입니다. 판매가는 직접 정합니다.
          </p>
        </>
      )}
    </Way>
  );
}

const Way = ({ title, action, children }: { title: string; action: ReactNode; children: ReactNode }) => (
  <div className="flex flex-col justify-between gap-5 rounded-md border border-neutral-300 p-5">
    <div className="space-y-3">
      <h3 className="font-bold">{title}</h3>
      {children}
    </div>
    {action}
  </div>
);

const Amount = ({ label, value }: { label: string; value: number }) => (
  <p>
    <span className="block text-sm text-neutral-600">{label}</span>
    <span className="text-xl font-bold">{won(value)}</span>
  </p>
);

const Go = ({ href, children }: { href: Route; children: string }) => (
  <Link href={href} className="block rounded-md bg-green-700 px-4 py-2 text-center font-medium text-white hover:bg-green-800">
    {children}
  </Link>
);
