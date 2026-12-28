import type { RequestHandler } from "express";
import { z } from "zod";
import { validate } from "../../validate.ts";
import { SUPPORT_CATEGORIES } from "./faqs.repository.ts";
import { addFaq, editFaq, listFaqs, removeFaq } from "./faqs.service.ts";

const idError = "질문 번호를 확인해 주세요.";
const idSchema = z.coerce.number(idError).int(idError).positive(idError);
const questionError = "질문을 입력해 주세요.";
const answerError = "답변을 입력해 주세요.";
const faqSchema = z.object(
  {
    category: z.enum(SUPPORT_CATEGORIES, "유형을 선택해 주세요."),
    question: z.string(questionError).trim().min(1, questionError).max(200, "질문은 200자까지 입력할 수 있습니다."),
    answer: z.string(answerError).trim().min(1, answerError).max(2000, "답변은 2,000자까지 입력할 수 있습니다."),
  },
  "유형, 질문, 답변을 입력해 주세요.",
);

export const getFaqs: RequestHandler = async (_req, res) => {
  res.json(await listFaqs());
};

export const postFaq: RequestHandler = async (req, res) => {
  res.status(201).json(await addFaq(validate(faqSchema, req.body)));
};

export const putFaq: RequestHandler = async (req, res) => {
  await editFaq(validate(idSchema, req.params.id), validate(faqSchema, req.body));
  res.status(204).end();
};

export const deleteFaqById: RequestHandler = async (req, res) => {
  await removeFaq(validate(idSchema, req.params.id));
  res.status(204).end();
};
