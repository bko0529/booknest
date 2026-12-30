import type { RequestHandler } from "express";
import { z } from "zod";
import { validate } from "../../validate.ts";
import { bookId, isbn } from "../books/books.schema.ts";
import { addDrafts, getDrafts, removeDraft } from "./listing-drafts.service.ts";

const addError = "담을 도서를 1권부터 20권까지 골라 주세요.";
const addSchema = z.object({ isbns: z.array(isbn, addError).min(1, addError).max(20, addError) }, addError);

export const getListingDrafts: RequestHandler = async (_req, res) => {
  res.json(await getDrafts(res.locals.user.id));
};

export const postListingDrafts: RequestHandler = async (req, res) => {
  res.status(201).json(await addDrafts(res.locals.user.id, validate(addSchema, req.body).isbns));
};

export const deleteListingDraft: RequestHandler = async (req, res) => {
  await removeDraft(res.locals.user.id, validate(bookId, req.params.bookId));
  res.status(204).end();
};
