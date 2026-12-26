import type { RequestHandler } from "express";
import { z } from "zod";
import { validate } from "../../validate.ts";
import { lookUpBooks } from "./book-lookup.service.ts";

const message = "ISBN이나 제목을 입력해 주세요.";
const lookupSchema = z.object({
  query: z.string(message).trim().min(1, message).max(100, "검색어는 100자까지 입력할 수 있습니다."),
});

export const getBookLookups: RequestHandler = async (req, res) => {
  res.json({ books: await lookUpBooks(validate(lookupSchema, req.query).query) });
};
