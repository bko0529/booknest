import type { RequestHandler } from "express";
import { z } from "zod";
import { validate } from "../../validate.ts";
import { MAX_STOCK } from "../books/books.schema.ts";
import { previewOrder } from "./order-preview.service.ts";

const MAX_LINES = 100;
const itemsError = "구매할 상품을 확인해 주세요.";

const previewSchema = z.object({
  // 상품 번호와 수량. 예: ?items=12:2,15:1
  items: z
    .string(itemsError)
    .regex(/^[1-9]\d{0,14}:[1-9]\d{0,6}(,[1-9]\d{0,14}:[1-9]\d{0,6})*$/, itemsError)
    .transform((value) =>
      value.split(",").map((item) => {
        const [productId, quantity] = item.split(":").map(Number);
        return { productId: productId!, quantity: quantity! };
      }),
    )
    .refine((lines) => lines.length <= MAX_LINES, `한 번에 ${MAX_LINES}종까지 살 수 있습니다.`)
    .refine((lines) => lines.every((line) => line.quantity <= MAX_STOCK), itemsError)
    .refine((lines) => new Set(lines.map((line) => line.productId)).size === lines.length, itemsError),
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
