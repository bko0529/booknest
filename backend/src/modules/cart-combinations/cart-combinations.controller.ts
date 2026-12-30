import type { RequestHandler } from "express";
import { z } from "zod";
import { validate } from "../../validate.ts";
import { GRADES, PRODUCT_TYPES } from "../books/search-books.repository.ts";
import { applyCombination, findCombination } from "./cart-combinations.service.ts";

const listOf = (value: unknown) => (typeof value === "string" ? value.split(",").filter(Boolean) : value);
const selectedError = "조합을 찾을 상품을 골라 주세요.";
// 예: ?selected=1,2&types=NEW,MEMBER&minGrade=GOOD
const searchSchema = z.object({
  selected: z.preprocess(
    listOf,
    z.array(z.coerce.number(selectedError).int(selectedError).positive(selectedError), selectedError).min(1, selectedError).max(100, selectedError),
  ),
  types: z.preprocess(
    listOf,
    z.array(z.enum(PRODUCT_TYPES, "판매 유형을 확인해 주세요."), "판매 유형을 골라 주세요.").min(1, "판매 유형을 하나 이상 골라 주세요."),
  ),
  minGrade: z.enum(GRADES, "가장 낮은 중고 등급을 골라 주세요."),
});
const applyError = "바꿀 조합을 확인해 주세요.";
const count = z.int(applyError).positive(applyError);
const applySchema = z.object(
  {
    items: z.array(z.object({ productId: count, price: count }, applyError), applyError).min(1, applyError).max(10, applyError),
    totalAmount: count,
  },
  applyError,
);

export const getCombination: RequestHandler = async (req, res) => {
  const { selected, types, minGrade } = validate(searchSchema, req.query);
  res.json(await findCombination(res.locals.user.id, selected, { types, minGrade }));
};

export const postCombination: RequestHandler = async (req, res) => {
  await applyCombination(res.locals.user.id, validate(applySchema, req.body));
  res.status(204).end();
};
