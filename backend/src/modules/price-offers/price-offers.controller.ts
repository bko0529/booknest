import type { RequestHandler } from "express";
import { z } from "zod";
import { validate } from "../../validate.ts";
import { findMyOffers } from "./price-offers.repository.ts";
import { acceptOffer, listReceived, makeOffer, rejectOffer } from "./price-offers.service.ts";

const id = (error: string) => z.coerce.number(error).int(error).positive(error);
const productIdSchema = id("상품 번호를 확인해 주세요.");
const offerIdSchema = id("제안 번호를 확인해 주세요.");
const bookSchema = z.object({ bookId: id("도서 번호를 확인해 주세요.") });
const pageSchema = z.object({ page: z.coerce.number().int().min(1).max(100_000).catch(1) });
const priceError = "제안 가격을 100원 단위로 입력해 주세요.";
const offerSchema = z.object(
  { price: z.int(priceError).positive(priceError).max(10_000_000, priceError).multipleOf(100, priceError) },
  priceError,
);

export const postOffer: RequestHandler = async (req, res) => {
  const productId = validate(productIdSchema, req.params.id);
  res.status(201).json(await makeOffer(res.locals.user.id, productId, validate(offerSchema, req.body).price));
};

export const getMyOffers: RequestHandler = async (req, res) => {
  res.json({ offers: await findMyOffers(res.locals.user.id, validate(bookSchema, req.query).bookId) });
};

export const getReceivedOffers: RequestHandler = async (req, res) => {
  res.json(await listReceived(res.locals.user.id, validate(pageSchema, req.query).page));
};

export const postAccept: RequestHandler = async (req, res) => {
  await acceptOffer(res.locals.user.id, validate(offerIdSchema, req.params.id));
  res.status(204).end();
};

export const postReject: RequestHandler = async (req, res) => {
  await rejectOffer(res.locals.user.id, validate(offerIdSchema, req.params.id));
  res.status(204).end();
};
