import type { RequestHandler } from "express";
import { z } from "zod";
import { readImages } from "../../middlewares/images.ts";
import { validate } from "../../validate.ts";
import { trackingFields } from "../deliveries/deliveries.controller.ts";
import { DISPUTE_REASONS } from "./disputes.repository.ts";
import {
  checkImage,
  getDisputeDetail,
  getDisputePreview,
  getDisputes,
  getMyDispute,
  judgeRefund,
  judgeSettle,
  openDispute,
  replyDispute,
  restrictDisputeSeller,
  sendBack,
} from "./disputes.service.ts";

const idError = "분쟁 번호를 확인해 주세요.";
const idSchema = z.coerce.number(idError).int(idError).positive(idError);
const pageSchema = z.object({ page: z.coerce.number().int().min(1).max(100_000).catch(1) });
const text = (name: string) =>
  z.string(`${name}을 입력해 주세요.`).trim().min(1, `${name}을 입력해 주세요.`).max(500, `${name}은 500자까지 입력할 수 있습니다.`);
const openSchema = z.object(
  { reason: z.enum(DISPUTE_REASONS, "분쟁 사유를 선택해 주세요."), detail: text("상세 내용") },
  "분쟁 사유를 입력해 주세요.",
);
const replySchema = z.object({ reply: text("소명 내용") }, "소명 내용을 입력해 주세요.");
const trackingSchema = z.object(trackingFields, "택배사와 송장번호를 입력해 주세요.");

export const getItemDisputePreview: RequestHandler = async (req, res) => {
  res.json(await getDisputePreview(res.locals.user.id, validate(idSchema, req.params.id)));
};

export const postItemDispute: RequestHandler = async (req, res) => {
  const itemId = validate(idSchema, req.params.id);
  res.status(201).json(await openDispute(res.locals.user.id, itemId, validate(openSchema, req.body), readImages(req)));
};

export const getDisputeById: RequestHandler = async (req, res) => {
  res.json(await getMyDispute(res.locals.user.id, validate(idSchema, req.params.id)));
};

export const postReply: RequestHandler = async (req, res) => {
  const id = validate(idSchema, req.params.id);
  await replyDispute(res.locals.user.id, id, validate(replySchema, req.body).reply, readImages(req));
  res.status(204).end();
};

export const postReturnShipment: RequestHandler = async (req, res) => {
  const id = validate(idSchema, req.params.id);
  await sendBack(res.locals.user.id, id, validate(trackingSchema, req.body));
  res.status(204).end();
};

export const checkDisputeImage: RequestHandler = async (req, res, next) => {
  await checkImage(String(req.params.name), res.locals.user);
  next();
};

export const getAllDisputes: RequestHandler = async (req, res) => {
  res.json(await getDisputes(validate(pageSchema, req.query).page));
};

export const getAnyDispute: RequestHandler = async (req, res) => {
  res.json(await getDisputeDetail(validate(idSchema, req.params.id)));
};

export const postRefund: RequestHandler = async (req, res) => {
  await judgeRefund(validate(idSchema, req.params.id));
  res.status(204).end();
};

export const postSettle: RequestHandler = async (req, res) => {
  await judgeSettle(validate(idSchema, req.params.id));
  res.status(204).end();
};

export const postRestrictSeller: RequestHandler = async (req, res) => {
  await restrictDisputeSeller(validate(idSchema, req.params.id));
  res.status(204).end();
};
