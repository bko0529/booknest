import type { RequestHandler } from "express";
import { z } from "zod";
import { validate } from "../../validate.ts";
import { answer, ask, listQuestions, removeAny, removeMine } from "./product-questions.service.ts";

const id = (error: string) => z.coerce.number(error).int(error).positive(error);
const productIdSchema = id("상품 번호를 확인해 주세요.");
const questionIdSchema = id("질문 번호를 확인해 주세요.");
const pageSchema = z.object({ page: z.coerce.number().int().min(1).max(100_000).catch(1) });
const text = (name: "질문" | "답변") =>
  z
    .string(`${name}을 입력해 주세요.`)
    .trim()
    .min(1, `${name}을 입력해 주세요.`)
    .max(300, `${name}은 300자까지 입력할 수 있습니다.`);
const questionSchema = z.object({ question: text("질문") }, "질문을 입력해 주세요.");
const answerSchema = z.object({ answer: text("답변") }, "답변을 입력해 주세요.");

export const getQuestions: RequestHandler = async (req, res) => {
  const { page } = validate(pageSchema, req.query);
  res.json(await listQuestions(validate(productIdSchema, req.params.id), res.locals.viewer?.id, page));
};

export const postQuestion: RequestHandler = async (req, res) => {
  const productId = validate(productIdSchema, req.params.id);
  res.status(201).json(await ask(res.locals.user.id, productId, validate(questionSchema, req.body).question));
};

export const postAnswer: RequestHandler = async (req, res) => {
  await answer(res.locals.user.id, validate(questionIdSchema, req.params.id), validate(answerSchema, req.body).answer);
  res.status(201).json({});
};

export const deleteQuestion: RequestHandler = async (req, res) => {
  await removeMine(res.locals.user.id, validate(questionIdSchema, req.params.id));
  res.status(204).end();
};

export const deleteQuestionByAdmin: RequestHandler = async (req, res) => {
  await removeAny(validate(questionIdSchema, req.params.id));
  res.status(204).end();
};
