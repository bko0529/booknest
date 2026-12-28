import type { RequestHandler } from "express";
import { z } from "zod";
import { validate } from "../../validate.ts";
import { GRADES } from "../books/search-books.repository.ts";
import { getAnyRequest, inspect, listAllRequests, reply, startInspection } from "./buyback-inspections.service.ts";
import { pageSchema, requestId } from "./buyback-requests.controller.ts";

const id = z.int("책 번호를 확인해 주세요.").positive("책 번호를 확인해 주세요.");
const gradeError = "모든 책의 등급을 골라 주세요.";
const inspectionSchema = z.object(
  { items: z.array(z.object({ id, grade: z.enum([...GRADES, "REJECT"], gradeError) }, gradeError), gradeError).max(30, gradeError) },
  gradeError,
);
const answerError = "책마다 동의나 반송을 골라 주세요.";
// 모두 매입 불가이면 고를 책이 없으므로 빈 목록도 받는다.
const replySchema = z.object(
  { items: z.array(z.object({ id, accept: z.boolean(answerError) }, answerError), answerError).max(30, answerError) },
  answerError,
);

export const getAdminBuybacks: RequestHandler = async (req, res) => {
  res.json(await listAllRequests(validate(pageSchema, req.query).page));
};

export const getAdminBuyback: RequestHandler = async (req, res) => {
  res.json(await getAnyRequest(validate(requestId, req.params.id)));
};

export const postInspectionStart: RequestHandler = async (req, res) => {
  await startInspection(validate(requestId, req.params.id));
  res.status(204).end();
};

export const postInspection: RequestHandler = async (req, res) => {
  await inspect(validate(requestId, req.params.id), validate(inspectionSchema, req.body).items);
  res.status(204).end();
};

export const postBuybackReply: RequestHandler = async (req, res) => {
  await reply(res.locals.user.id, validate(requestId, req.params.id), validate(replySchema, req.body).items);
  res.status(204).end();
};
