import type { RequestHandler } from "express";
import { z } from "zod";
import { carriers } from "../../external/courier.ts";
import { validate } from "../../validate.ts";
import { getWaitingDeliveries, ship, startPreparing } from "./deliveries.service.ts";

const idError = "배송 번호를 확인해 주세요.";
const deliveryId = z.coerce.number(idError).int(idError).positive(idError);
const pageSchema = z.object({ page: z.coerce.number().int().min(1).max(100_000).catch(1) });
const trackingError = "송장번호를 숫자 10~14자리로 입력해 주세요.";
const itemsError = "보낼 상품을 확인해 주세요.";
// 분쟁 상품을 돌려보낼 때도 쓴다.
export const trackingFields = {
  carrier: z.enum(carriers, "택배사를 선택해 주세요."),
  // 송장에 적힌 대로 붙임표나 띄어쓰기를 넣어도 숫자만 저장한다.
  trackingNo: z
    .string(trackingError)
    .transform((value) => value.replace(/[\s-]/g, ""))
    .pipe(z.string().regex(/^\d{10,14}$/, trackingError)),
};
const shipSchema = z.object(
  { itemIds: z.array(z.int(itemsError), itemsError).min(1, itemsError), ...trackingFields },
  "택배사와 송장번호를 입력해 주세요.",
);

export const getCarriers: RequestHandler = (_req, res) => {
  res.json({ carriers });
};

// 관리자는 북네스트의 배송을, 판매 회원은 자기 배송만 다룬다.
export const getOurDeliveries: RequestHandler = async (req, res) => {
  res.json(await getWaitingDeliveries(null, validate(pageSchema, req.query).page));
};

export const getMyDeliveries: RequestHandler = async (req, res) => {
  res.json(await getWaitingDeliveries(res.locals.user.id, validate(pageSchema, req.query).page));
};

export const postPrepare: RequestHandler = async (req, res) => {
  await startPreparing(validate(deliveryId, req.params.id));
  res.status(204).end();
};

export const postShipOurs: RequestHandler = async (req, res) => {
  const id = validate(deliveryId, req.params.id);
  const { itemIds, ...tracking } = validate(shipSchema, req.body);
  await ship(id, tracking, itemIds);
  res.status(204).end();
};

export const postShipMine: RequestHandler = async (req, res) => {
  const id = validate(deliveryId, req.params.id);
  const { itemIds, ...tracking } = validate(shipSchema, req.body);
  await ship(id, tracking, itemIds, res.locals.user.id);
  res.status(204).end();
};
