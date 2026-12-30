import type { RequestHandler } from "express";
import { z } from "zod";
import { validate } from "../../validate.ts";
import { isbn } from "../books/books.schema.ts";
import { GRADES } from "../books/search-books.repository.ts";
import { compareSelling } from "./sell-comparisons.service.ts";

const querySchema = z.object({ isbn, grade: z.enum(GRADES, "등급을 선택해 주세요.") });

export const getSellComparison: RequestHandler = async (req, res) => {
  const { isbn, grade } = validate(querySchema, req.query);
  res.json(await compareSelling(isbn, grade));
};
