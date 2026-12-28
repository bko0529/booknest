import { withTransaction } from "../../db.ts";
import type { BookInfo } from "../../external/book-info.ts";
import { AppError } from "../../middlewares/error.ts";
import { getBookByIsbn } from "../books/book-lookup.service.ts";
import { insertBookIfMissing } from "../books/books.repository.ts";
import { GRADES } from "../books/search-books.repository.ts";
import { toTerms } from "../books/search-books.service.ts";
import { countBuybackOnSale, findPricedBooks, findPrices, type GradePrices, savePrices } from "./buyback-prices.repository.ts";

const PAGE_SIZE = 20;
// 판매 중인 직매입 중고가 이만큼 있으면 더 사들이지 않는다 (FR-BB-01).
export const MAX_ON_SALE = 10;

export type Quote = {
  prices: GradePrices;
  // 매입할 수 없는 까닭. 매입할 수 있으면 null
  unavailable: "NO_PRICE" | "ENOUGH_STOCK" | null;
};

export function toQuote(prices: GradePrices, onSaleCount: number): Quote {
  if (GRADES.every((grade) => prices[grade] === null)) return { prices, unavailable: "NO_PRICE" };
  return { prices, unavailable: onSaleCount >= MAX_ON_SALE ? "ENOUGH_STOCK" : null };
}

// 도서의 등급별 예상 매입가 (FR-BB-01)
export async function getQuote(isbn: string): Promise<Quote & { book: BookInfo }> {
  const [book, prices, onSaleCount] = await Promise.all([getBookByIsbn(isbn), findPrices(isbn), countBuybackOnSale(isbn)]);
  return { book, ...toQuote(prices, onSaleCount) };
}

export async function listPrices(query: string, page: number) {
  return { ...(await findPricedBooks(toTerms(query), page, PAGE_SIZE)), page, pageSize: PAGE_SIZE };
}

// 입력을 잘못해 손해 보지 않도록 정가보다 비싸거나, 나쁜 등급이 더 비싼 매입가는 막는다.
function checkPrices(prices: GradePrices, listPrice: number): void {
  const set = GRADES.flatMap((grade) => prices[grade] ?? []);
  if (set.some((price) => price > listPrice)) {
    throw new AppError(400, "PRICE_OUT_OF_RANGE", `매입가는 정가(${listPrice.toLocaleString("ko-KR")}원)보다 높을 수 없습니다.`);
  }
  if (set.some((price, index) => index > 0 && price > set[index - 1]!)) {
    throw new AppError(400, "PRICE_ORDER", "더 좋은 등급의 매입가가 낮을 수 없습니다. 최상, 상, 중 순서로 확인해 주세요.");
  }
}

// 이미 접수된 매입 신청은 신청할 때의 매입가를 따로 저장하므로 바뀌지 않는다 (FR-BB-10).
export async function setPrices(isbn: string, prices: GradePrices): Promise<void> {
  const info = await getBookByIsbn(isbn);
  await withTransaction(async (conn) => {
    // 도서 줄이 잠기므로 두 관리자가 함께 저장해도 섞이지 않는다.
    const book = await insertBookIfMissing(conn, info);
    checkPrices(prices, book.listPrice);
    await savePrices(conn, book.id, prices);
  });
}
