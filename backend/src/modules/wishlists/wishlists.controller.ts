import type { RequestHandler } from "express";
import { z } from "zod";
import { validate } from "../../validate.ts";
import { bookId } from "../books/books.schema.ts";
import { deleteWish, findWishlist, isWished } from "./wishlists.repository.ts";
import { addWish } from "./wishlists.service.ts";

const wishSchema = z.object({ bookId }, "도서 번호를 확인해 주세요.");

export const getWishlist: RequestHandler = async (_req, res) => {
  res.json({ books: await findWishlist(res.locals.user.id) });
};

export const getWish: RequestHandler = async (req, res) => {
  res.json({ wished: await isWished(res.locals.user.id, validate(bookId, req.params.bookId)) });
};

export const postWish: RequestHandler = async (req, res) => {
  await addWish(res.locals.user.id, validate(wishSchema, req.body).bookId);
  res.status(204).end();
};

export const deleteWishById: RequestHandler = async (req, res) => {
  await deleteWish(res.locals.user.id, validate(bookId, req.params.bookId));
  res.status(204).end();
};
