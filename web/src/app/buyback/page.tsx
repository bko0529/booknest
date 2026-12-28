import type { Metadata } from "next";
import { Suspense } from "react";
import { requireMe } from "@/lib/api";
import { grades, gradeGuides } from "@/lib/labels";
import { FindQuote } from "./find-quote";

export const metadata: Metadata = { title: "책 팔기 | 북네스트" };

const gradeKeys = ["BEST", "GOOD", "FAIR"] as const;

export default function BuybackPage() {
  return (
    <main className="mx-auto max-w-lg px-6 py-12">
      <h1 className="mb-2 text-2xl font-bold">책 팔기</h1>
      <p className="mb-8 break-keep text-neutral-600">다 읽은 책을 북네스트가 사들입니다. 등급별로 받을 금액을 먼저 확인해 보세요.</p>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <Quote />
      </Suspense>
      <section className="mt-10 rounded-md bg-neutral-100 p-4 text-sm">
        <h2 className="mb-2 font-bold">등급 기준</h2>
        <dl className="grid grid-cols-[4rem_1fr] gap-y-1">
          {gradeKeys.map((grade) => (
            <div key={grade} className="contents">
              <dt className="font-medium">{grades[grade]}</dt>
              <dd className="break-keep">{gradeGuides[grade]}</dd>
            </div>
          ))}
          <dt className="font-medium text-red-700">매입 불가</dt>
          <dd className="break-keep">물에 젖었거나, 페이지가 찢어지거나 빠졌거나, 필기가 전체의 10%를 넘음</dd>
        </dl>
      </section>
    </main>
  );
}

async function Quote() {
  await requireMe("/buyback");
  return <FindQuote />;
}
