import type { RequestHandler } from "express";
import { validate } from "../../validate.ts";
import { getBookDetail } from "./book-detail.service.ts";
import { bookId } from "./books.schema.ts";

export const getBookById: RequestHandler = async (req, res) => {
  res.json(await getBookDetail(validate(bookId, req.params.id)));
};
