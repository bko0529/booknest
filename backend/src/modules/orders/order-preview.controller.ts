import type { RequestHandler } from "express";
import { z } from "zod";
import { validate } from "../../validate.ts";
import { previewOrder } from "./order-preview.service.ts";
import { orderLinesText } from "./orders.schema.ts";

const previewSchema = z.object({
  items: orderLinesText,
  point: z
    .string("적립금을 확인해 주세요.")
    .regex(/^\d{1,9}$/, "적립금을 숫자로 입력해 주세요.")
    .default("0")
    .transform(Number),
});

export const getOrderPreview: RequestHandler = async (req, res) => {
  const { items, point } = validate(previewSchema, req.query);
  res.json(await previewOrder(res.locals.user.id, items, point));
};
