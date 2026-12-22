import type { RequestHandler } from "express";
import { z } from "zod";
import { validate } from "../../validate.ts";
import { GRADES, PRODUCT_TYPES, SORTS } from "./search-books.repository.ts";
import { searchBooks } from "./search-books.service.ts";

// 화면의 빈 입력칸은 조건을 고르지 않은 것으로 본다.
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === "" ? undefined : value), schema.optional());

// types=NEW&types=MEMBER처럼 같은 이름을 여러 번 쓸 수 있다.
const choices = <const T extends readonly [string, ...string[]]>(values: T, message: string) =>
  z.preprocess(
    (value) => (value === undefined || value === "" ? [] : Array.isArray(value) ? value : [value]),
    z.array(z.enum(values, message)),
  );

const price = (label: string) => {
  const message = `${label} 가격은 0 이상의 숫자로 입력해 주세요.`;
  return optional(z.string(message).trim().regex(/^\d{1,9}$/, message).transform(Number));
};

const searchSchema = z
  .object({
    query: z.string("검색어를 확인해 주세요.").trim().max(100, "검색어는 100자까지 입력할 수 있습니다.").default(""),
    categoryId: optional(z.coerce.number("카테고리를 확인해 주세요.").int("카테고리를 확인해 주세요.")),
    minPrice: price("최소"),
    maxPrice: price("최대"),
    types: choices(PRODUCT_TYPES, "판매 유형을 확인해 주세요."),
    grades: choices(GRADES, "중고 등급을 확인해 주세요."),
    excludeSoldOut: z.string().optional().transform((value) => value === "true"),
    sort: optional(z.enum(SORTS, "정렬 방법을 확인해 주세요.")).transform((value) => value ?? "ACCURACY"),
    page: z.coerce.number().int().min(1).max(100_000).catch(1),
  })
  .refine(({ minPrice, maxPrice }) => minPrice === undefined || maxPrice === undefined || minPrice <= maxPrice, {
    message: "최소 가격은 최대 가격보다 클 수 없습니다.",
  });

export const getBooks: RequestHandler = async (req, res) => {
  const { query, page, ...options } = validate(searchSchema, req.query);
  res.json(await searchBooks(query, options, page));
};
