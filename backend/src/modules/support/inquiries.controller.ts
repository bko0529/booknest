import type { RequestHandler } from "express";
import { z } from "zod";
import { keepImageUrls, readImages } from "../../middlewares/images.ts";
import { validate } from "../../validate.ts";
import { SUPPORT_CATEGORIES } from "./faqs.repository.ts";
import { INQUIRY_STATUSES } from "./inquiries.repository.ts";
import {
  addInquiry,
  answerInquiry,
  checkInquiryImage,
  editInquiry,
  getInquiry,
  getMyInquiry,
  getTargets,
  listInquiries,
  listMyInquiries,
  removeInquiry,
} from "./inquiries.service.ts";

const idError = "문의 번호를 확인해 주세요.";
const idSchema = z.coerce.number(idError).int(idError).positive(idError);
const pageSchema = z.object({ page: z.coerce.number().int().min(1).max(100_000).catch(1) });
const text = (name: string, max: number) => {
  const required = `${name}을 입력해 주세요.`;
  return z.string(required).trim().min(1, required).max(max, `${name}은 ${max.toLocaleString("ko-KR")}자까지 입력할 수 있습니다.`);
};
// 사진과 함께 보내는 값은 모두 글자로 온다. 첨부하지 않으면 보내지 않거나 비워서 보낸다.
const targetError = "첨부할 내역을 다시 선택해 주세요.";
const targetId = z
  .string(targetError)
  .regex(/^([1-9]\d{0,14})?$/, targetError)
  .transform((value) => (value ? Number(value) : null))
  .default(null);
const inquirySchema = z.object(
  {
    category: z.enum(SUPPORT_CATEGORIES, "문의 유형을 선택해 주세요."),
    title: text("제목", 100),
    content: text("내용", 1000),
    orderItemId: targetId,
    buybackRequestId: targetId,
  },
  "문의 유형, 제목, 내용을 입력해 주세요.",
);
const editSchema = inquirySchema.extend({ keepImageUrls });
// 잘못된 조건은 없는 것으로 본다.
const filterSchema = pageSchema.extend({
  category: z.enum(SUPPORT_CATEGORIES).optional().catch(undefined),
  status: z.enum(INQUIRY_STATUSES).optional().catch(undefined),
});
const answerError = "답변을 입력해 주세요.";
const answerSchema = z.object(
  { answer: z.string(answerError).trim().min(1, answerError).max(1000, "답변은 1,000자까지 입력할 수 있습니다.") },
  answerError,
);

export const getInquiryTargets: RequestHandler = async (_req, res) => {
  res.json(await getTargets(res.locals.user.id));
};

export const postInquiry: RequestHandler = async (req, res) => {
  res.status(201).json(await addInquiry(res.locals.user.id, validate(inquirySchema, req.body), readImages(req)));
};

export const getMyInquiries: RequestHandler = async (req, res) => {
  res.json(await listMyInquiries(res.locals.user.id, validate(pageSchema, req.query).page));
};

export const getMyInquiryById: RequestHandler = async (req, res) => {
  res.json(await getMyInquiry(res.locals.user.id, validate(idSchema, req.params.id)));
};

export const putInquiry: RequestHandler = async (req, res) => {
  const id = validate(idSchema, req.params.id);
  await editInquiry(res.locals.user.id, id, validate(editSchema, req.body), readImages(req));
  res.status(204).end();
};

export const deleteInquiryById: RequestHandler = async (req, res) => {
  await removeInquiry(res.locals.user.id, validate(idSchema, req.params.id));
  res.status(204).end();
};

export const checkImage: RequestHandler = async (req, res, next) => {
  await checkInquiryImage(String(req.params.name), res.locals.user);
  next();
};

export const getAllInquiries: RequestHandler = async (req, res) => {
  const { page, ...filter } = validate(filterSchema, req.query);
  res.json(await listInquiries(filter, page));
};

export const getAnyInquiry: RequestHandler = async (req, res) => {
  res.json(await getInquiry(validate(idSchema, req.params.id)));
};

export const postAnswer: RequestHandler = async (req, res) => {
  await answerInquiry(res.locals.user.id, validate(idSchema, req.params.id), validate(answerSchema, req.body).answer);
  res.status(204).end();
};
