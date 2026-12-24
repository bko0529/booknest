import type { Request, RequestHandler } from "express";
import { z } from "zod";
import { validate } from "../../validate.ts";
import { bookId } from "../books/books.schema.ts";
import { addReview, deleteMyReview, editReview, getMyReview, getReviews, removeReview } from "./reviews.service.ts";

const idError = "리뷰 번호를 확인해 주세요.";
const idSchema = z.coerce.number(idError).int(idError).positive(idError);
const pageSchema = z.object({ page: z.coerce.number().int().min(1).max(100_000).catch(1) });
const ratingError = "평점을 1점부터 5점까지 선택해 주세요.";
const contentError = "리뷰 내용을 입력해 주세요.";
// 사진과 함께 보내는 값은 모두 글자로 온다.
const reviewSchema = z.object(
  {
    rating: z.string(ratingError).regex(/^[1-5]$/, ratingError).transform(Number),
    content: z.string(contentError).trim().min(1, contentError).max(500, "리뷰 내용은 500자까지 입력할 수 있습니다."),
  },
  "평점과 리뷰 내용을 입력해 주세요.",
);
// 같은 이름의 값을 하나만 보내면 배열이 아니라 글자로 온다.
const keepImageUrls = z.preprocess(
  (value) => [...new Set([value ?? []].flat())],
  z.array(z.string("남길 사진을 확인해 주세요."), "남길 사진을 확인해 주세요."),
);
const editSchema = reviewSchema.extend({ keepImageUrls });

const readImages = (req: Request) => ((req.files ?? []) as Express.Multer.File[]).map((file) => file.buffer);

export const getBookReviews: RequestHandler = async (req, res) => {
  res.json(await getReviews(validate(bookId, req.params.id), validate(pageSchema, req.query).page));
};

export const getMine: RequestHandler = async (req, res) => {
  res.json(await getMyReview(res.locals.user.id, validate(bookId, req.params.id)));
};

export const postReview: RequestHandler = async (req, res) => {
  const id = validate(bookId, req.params.id);
  res.status(201).json(await addReview(res.locals.user.id, id, validate(reviewSchema, req.body), readImages(req)));
};

export const putReview: RequestHandler = async (req, res) => {
  const id = validate(idSchema, req.params.id);
  await editReview(res.locals.user.id, id, validate(editSchema, req.body), readImages(req));
  res.status(204).end();
};

export const deleteReviewById: RequestHandler = async (req, res) => {
  await deleteMyReview(res.locals.user.id, validate(idSchema, req.params.id));
  res.status(204).end();
};

export const deleteReviewByAdmin: RequestHandler = async (req, res) => {
  await removeReview(validate(idSchema, req.params.id));
  res.status(204).end();
};
