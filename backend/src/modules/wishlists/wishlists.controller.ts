import type { RequestHandler } from "express";
import { z } from "zod";
import { validate } from "../../validate.ts";
import { bookId } from "../books/books.schema.ts";
import { deleteWish, findWish, findWishlist } from "./wishlists.repository.ts";
import { addWish, setTargetPrice } from "./wishlists.service.ts";

const wishSchema = z.object({ bookId }, "도서 번호를 확인해 주세요.");
const priceError = "희망 가격을 100원 단위로 입력해 주세요.";
// null이면 희망 가격을 지운다.
const targetPriceSchema = z.object(
  { targetPrice: z.int(priceError).positive(priceError).max(10_000_000, priceError).multipleOf(100, priceError).nullable() },
  priceError,
);

export const getWishlist: RequestHandler = async (_req, res) => {
  res.json({ books: await findWishlist(res.locals.user.id) });
};

export const getWish: RequestHandler = async (req, res) => {
  const wish = await findWish(res.locals.user.id, validate(bookId, req.params.bookId));
  res.json({ wished: wish !== null, targetPrice: wish?.targetPrice ?? null });
};

export const postWish: RequestHandler = async (req, res) => {
  await addWish(res.locals.user.id, validate(wishSchema, req.body).bookId);
  res.status(204).end();
};

export const deleteWishById: RequestHandler = async (req, res) => {
  await deleteWish(res.locals.user.id, validate(bookId, req.params.bookId));
  res.status(204).end();
};

export const putTargetPrice: RequestHandler = async (req, res) => {
  const { targetPrice } = validate(targetPriceSchema, req.body);
  await setTargetPrice(res.locals.user.id, validate(bookId, req.params.bookId), targetPrice);
  res.status(204).end();
};
