import type { RequestHandler } from "express";
import { z } from "zod";
import { readImages } from "../../middlewares/images.ts";
import { validate } from "../../validate.ts";
import { draftDescription, suggestGrade } from "./ai-photos.service.ts";
import { agreeToAi, getAiTerm } from "./ai-usage.service.ts";

const consentError = "동의할 내용을 확인해 주세요.";
const consentSchema = z.object({ version: z.string(consentError).max(20, consentError) }, consentError);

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
