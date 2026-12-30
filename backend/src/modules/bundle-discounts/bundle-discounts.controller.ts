import type { RequestHandler } from "express";
import { z } from "zod";
import { validate } from "../../validate.ts";
import { getBundleDiscount, saveBundleDiscount } from "./bundle-discounts.service.ts";

const amountError = "할인 금액을 500원부터 10,000원까지 100원 단위로 입력해 주세요.";
// null이면 할인을 해제한다.
const bundleDiscountSchema = z.object(
  { amount: z.int(amountError).min(500, amountError).max(10_000, amountError).multipleOf(100, amountError).nullable() },
  amountError,
);

export const getMyBundleDiscount: RequestHandler = async (_req, res) => {
  res.json({ amount: await getBundleDiscount(res.locals.user.id) });
};

export const putMyBundleDiscount: RequestHandler = async (req, res) => {
  await saveBundleDiscount(res.locals.user.id, validate(bundleDiscountSchema, req.body).amount);
  res.status(204).end();
};
