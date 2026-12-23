import type { RequestHandler } from "express";
import { z } from "zod";
import { validate } from "../../validate.ts";
import {
  approveReturn,
  completeReturn,
  getCanceledItems,
  getReturnDetail,
  getReturnPreview,
  getReturns,
  rejectReturn,
  requestReturn,
} from "./returns.service.ts";

const idError = "요청 번호를 확인해 주세요.";
const idSchema = z.coerce.number(idError).int(idError).positive(idError);
const pageSchema = z.object({ page: z.coerce.number().int().min(1).max(100_000).catch(1) });
const text = (name: string) =>
  z.string(`${name}를 입력해 주세요.`).trim().min(1, `${name}를 입력해 주세요.`).max(300, `${name}는 300자까지 입력할 수 있습니다.`);
const requestSchema = z.object(
  {
    reason: z.enum(["CHANGE_OF_MIND", "DEFECT", "WRONG_ITEM", "GRADE_MISMATCH"], "반품 사유를 선택해 주세요."),
    detail: text("상세 사유"),
  },
  "반품 사유를 입력해 주세요.",
);
const rejectSchema = z.object({ rejectReason: text("거절 사유") }, "거절 사유를 입력해 주세요.");
const resultError = "검수 결과를 선택해 주세요.";
const completeSchema = z.object({ resellable: z.boolean(resultError) }, resultError);

export const getItemReturnPreview: RequestHandler = async (req, res) => {
  res.json(await getReturnPreview(res.locals.user.id, validate(idSchema, req.params.id)));
};

export const postItemReturn: RequestHandler = async (req, res) => {
  const itemId = validate(idSchema, req.params.id);
  const images = ((req.files ?? []) as Express.Multer.File[]).map((file) => file.buffer);
  res.status(201).json(await requestReturn(res.locals.user.id, itemId, validate(requestSchema, req.body), images));
};

export const getCanceled: RequestHandler = async (req, res) => {
  res.json(await getCanceledItems(validate(pageSchema, req.query).page));
};

export const getReturnRequests: RequestHandler = async (req, res) => {
  res.json(await getReturns(validate(pageSchema, req.query).page));
};

export const getReturnRequest: RequestHandler = async (req, res) => {
  res.json(await getReturnDetail(validate(idSchema, req.params.id)));
};

export const postApprove: RequestHandler = async (req, res) => {
  await approveReturn(validate(idSchema, req.params.id));
  res.status(204).end();
};

export const postReject: RequestHandler = async (req, res) => {
  await rejectReturn(validate(idSchema, req.params.id), validate(rejectSchema, req.body).rejectReason);
  res.status(204).end();
};

export const postComplete: RequestHandler = async (req, res) => {
  await completeReturn(validate(idSchema, req.params.id), validate(completeSchema, req.body).resellable);
  res.status(204).end();
};
