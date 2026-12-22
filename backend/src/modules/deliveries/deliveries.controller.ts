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
const shipSchema = z.object(
  {
    itemIds: z.array(z.int(itemsError), itemsError).min(1, itemsError),
    carrier: z.enum(carriers, "택배사를 선택해 주세요."),
    // 송장에 적힌 대로 붙임표나 띄어쓰기를 넣어도 숫자만 저장한다.
    trackingNo: z
      .string(trackingError)
      .transform((value) => value.replace(/[\s-]/g, ""))
      .pipe(z.string().regex(/^\d{10,14}$/, trackingError)),
  },
  "택배사와 송장번호를 입력해 주세요.",
);

export const getCarriers: RequestHandler = (_req, res) => {
  res.json({ carriers });
};

export const getDeliveries: RequestHandler = async (req, res) => {
  res.json(await getWaitingDeliveries(validate(pageSchema, req.query).page));
};

export const postPrepare: RequestHandler = async (req, res) => {
  await startPreparing(validate(deliveryId, req.params.id));
  res.status(204).end();
};

export const postShip: RequestHandler = async (req, res) => {
  const id = validate(deliveryId, req.params.id);
  const { itemIds, ...tracking } = validate(shipSchema, req.body);
  await ship(id, tracking, itemIds);
  res.status(204).end();
};
