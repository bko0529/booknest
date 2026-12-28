import type { RequestHandler } from "express";
import { z } from "zod";
import { validate } from "../../validate.ts";
import { integer, isbn } from "../books/books.schema.ts";
import { getQuote, listPrices, setPrices } from "./buyback-prices.service.ts";

const listSchema = z.object({
  query: z.string("검색어를 확인해 주세요.").trim().max(100, "검색어는 100자까지 입력할 수 있습니다.").default(""),
  page: z.coerce.number().int().min(1).max(100_000).catch(1),
});
// 빠뜨린 등급을 매입하지 않는 것으로 잘못 알지 않게, 세 등급을 모두 받는다.
const price = (label: string) => integer(`${label} 매입가를`, 1, 10_000_000).nullable();
const pricesSchema = z.object({ BEST: price("최상"), GOOD: price("상"), FAIR: price("중") }, "등급별 매입가를 입력해 주세요.");

export const getBuybackQuote: RequestHandler = async (req, res) => {
  res.json(await getQuote(validate(isbn, req.query.isbn)));
};

export const getBuybackPrices: RequestHandler = async (req, res) => {
  const { query, page } = validate(listSchema, req.query);
  res.json(await listPrices(query, page));
};

export const putBuybackPrices: RequestHandler = async (req, res) => {
  await setPrices(validate(isbn, req.params.isbn), validate(pricesSchema, req.body));
  res.status(204).end();
};
