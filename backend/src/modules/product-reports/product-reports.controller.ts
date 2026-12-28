import type { RequestHandler } from "express";
import { z } from "zod";
import { validate } from "../../validate.ts";
import { REPORT_REASONS } from "./product-reports.repository.ts";
import {
  dismiss,
  getProductForAdmin,
  hide,
  listHidden,
  listReported,
  reportProduct,
  unhide,
} from "./product-reports.service.ts";

const idError = "상품 번호를 확인해 주세요.";
const idSchema = z.coerce.number(idError).int(idError).positive(idError);
const pageSchema = z.object({ page: z.coerce.number().int().min(1).max(100_000).catch(1) });
const text = (name: string, object: string, topic: string, max: number) =>
  z
    .string(`${name}${object} 입력해 주세요.`)
    .trim()
    .min(1, `${name}${object} 입력해 주세요.`)
    .max(max, `${name}${topic} ${max}자까지 입력할 수 있습니다.`);
const reportSchema = z.object(
  { reason: z.enum(REPORT_REASONS, "신고 사유를 선택해 주세요."), detail: text("상세 내용", "을", "은", 300) },
  "신고 사유를 입력해 주세요.",
);
const hideSchema = z.object({ reason: text("숨김 사유", "를", "는", 200) }, "숨김 사유를 입력해 주세요.");

export const postReport: RequestHandler = async (req, res) => {
  await reportProduct(res.locals.user.id, validate(idSchema, req.params.id), validate(reportSchema, req.body));
  res.status(201).json({});
};

export const getReportedProducts: RequestHandler = async (req, res) => {
  res.json(await listReported(validate(pageSchema, req.query).page));
};

export const getHiddenProducts: RequestHandler = async (req, res) => {
  res.json(await listHidden(validate(pageSchema, req.query).page));
};

export const getAnyMemberProduct: RequestHandler = async (req, res) => {
  res.json(await getProductForAdmin(validate(idSchema, req.params.id)));
};

export const postHide: RequestHandler = async (req, res) => {
  await hide(res.locals.user.id, validate(idSchema, req.params.id), validate(hideSchema, req.body).reason);
  res.status(204).end();
};

export const postUnhide: RequestHandler = async (req, res) => {
  await unhide(validate(idSchema, req.params.id));
  res.status(204).end();
};

export const postDismiss: RequestHandler = async (req, res) => {
  await dismiss(res.locals.user.id, validate(idSchema, req.params.id));
  res.status(204).end();
};
