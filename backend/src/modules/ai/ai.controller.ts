import type { RequestHandler } from "express";
import { z } from "zod";
import { readImages } from "../../middlewares/images.ts";
import { validate } from "../../validate.ts";
import { integer, text } from "../books/books.schema.ts";
import { draftDescription, suggestGrade } from "./ai-photos.service.ts";
import { agreeToAi, getAiTerm } from "./ai-usage.service.ts";
import { recommend } from "./recommendations.service.ts";
import { findShelfBooks } from "./shelf-photos.service.ts";

const consentError = "동의할 내용을 확인해 주세요.";
const consentSchema = z.object({ version: z.string(consentError).max(20, consentError) }, consentError);

const recommendationSchema = z.object(
  { wish: text("읽고 싶은 상황이나 취향을", 200), budget: integer("예산을", 1, 10_000_000) },
  "읽고 싶은 상황이나 취향을 입력해 주세요.",
);

export const getAiConsent: RequestHandler = async (_req, res) => {
  res.json(await getAiTerm(res.locals.user.id));
};

export const putAiConsent: RequestHandler = async (req, res) => {
  await agreeToAi(res.locals.user.id, validate(consentSchema, req.body).version);
  res.status(204).end();
};

export const postAiDescription: RequestHandler = async (req, res) => {
  res.json(await draftDescription(res.locals.user.id, readImages(req)));
};

export const postAiGrade: RequestHandler = async (req, res) => {
  res.json(await suggestGrade(res.locals.user.id, readImages(req)));
};

export const postShelfPhoto: RequestHandler = async (req, res) => {
  res.json(await findShelfBooks(res.locals.user.id, readImages(req)));
};

export const postRecommendation: RequestHandler = async (req, res) => {
  const { wish, budget } = validate(recommendationSchema, req.body);
  res.json(await recommend(res.locals.user.id, wish, budget));
};
