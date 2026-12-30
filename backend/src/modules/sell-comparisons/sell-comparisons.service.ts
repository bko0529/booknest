import type { Grade } from "../buybacks/buyback-prices.repository.ts";
import { getQuote } from "../buybacks/buyback-prices.service.ts";
import { calculatePayout } from "../buybacks/buyback-payout.ts";
import { recentTrades } from "../member-products/member-products.service.ts";
import { calculateSettlement } from "../settlements/settlements.service.ts";

// 북네스트에 팔 때와 회원에게 팔 때 받을 금액을 비교한다 (FR-MK-16).
// 매입 불가이면 booknest에 까닭만, 최근 거래가 없으면 member에 null을 넣는다.
export async function compareSelling(isbn: string, grade: Grade) {
  const [{ book, prices, unavailable }, { grades }] = await Promise.all([getQuote(isbn), recentTrades(isbn)]);
  const price = prices[grade];
  const trade = grades.find((found) => found.grade === grade);
  return {
    book,
    grade,
    booknest:
      unavailable !== null || price === null
        ? { unavailable: unavailable ?? "NO_PRICE" }
        : { unavailable: null, cash: price, point: calculatePayout("POINT", price, 0) },
    // 배송비는 구매자가 따로 내므로 넣지 않는다.
    member: trade
      ? { averagePrice: trade.averagePrice, count: trade.count, ...calculateSettlement(trade.averagePrice, 0) }
      : null,
  };
}
