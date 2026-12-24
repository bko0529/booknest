"use client";

import { useEffect, useState } from "react";
import { won } from "@/components/book-card";
import type { RecentTrades } from "@/lib/api";
import { formatDate } from "@/lib/format-date";
import { grades } from "@/lib/labels";
import { getJson } from "@/lib/post";

// 판매가를 정할 때 참고할 가격. 불러오지 못해도 판매 등록은 할 수 있다.
export function RecentTradePrices({ isbn }: { isbn: string }) {
  const [trades, setTrades] = useState<RecentTrades>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    let ignore = false;
    void getJson<RecentTrades>(`/api/recent-trades?${new URLSearchParams({ isbn })}`).then((result) => {
      if (ignore) return;
      if (result.ok) setTrades(result.data);
      else setError(result.error.message);
    });
    return () => {
      ignore = true;
    };
  }, [isbn]);

  return (
    <section className="mb-8 rounded-md bg-neutral-100 p-4 text-sm">
      <h2 className="mb-2 font-bold">최근 6개월 거래가</h2>
      {error ? <p>{error}</p> : trades ? <Trades trades={trades} /> : <p className="text-neutral-600">불러오는 중...</p>}
    </section>
  );
}

function Trades({ trades }: { trades: RecentTrades }) {
  if (trades.grades.length === 0) {
    return (
      <p className="break-keep">
        최근 6개월 동안 거래된 회원 중고가 없습니다.{" "}
        {trades.newPrice === null ? "지금 판매하는 새 책도 없습니다." : `새 책은 ${won(trades.newPrice)}에 팔고 있습니다.`}
      </p>
    );
  }
  return (
    <dl className="space-y-3">
      {trades.grades.map(({ grade, averagePrice, trades: recent }) => (
        <div key={grade}>
          <dt className="font-medium">
            {grades[grade]} 평균 {won(averagePrice)}
          </dt>
          <dd>
            <ul className="text-neutral-600">
              {recent.map((trade, index) => (
                <li key={index} className="flex justify-between gap-4">
                  <span>{formatDate(trade.completedAt)}</span>
                  <span>{won(trade.price)}</span>
                </li>
              ))}
            </ul>
          </dd>
        </div>
      ))}
    </dl>
  );
}
