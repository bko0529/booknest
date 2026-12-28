import type { RequestHandler } from "express";
import { z } from "zod";
import { validate } from "../../validate.ts";
import { listWaitingItems, registerBuybackProduct } from "./buyback-products.service.ts";
import { pageSchema } from "./buyback-requests.controller.ts";

const priceError = "판매가는 1원 이상의 숫자로 입력해 주세요.";
const productSchema = z.object({
  itemId: z.int("책 번호를 확인해 주세요.").positive("책 번호를 확인해 주세요."),
  price: z.int(priceError).positive(priceError),
});

export const getWaitingItems: RequestHandler = async (req, res) => {
  res.json(await listWaitingItems(validate(pageSchema, req.query).page));
};

export const postBuybackProduct: RequestHandler = async (req, res) => {
  const { itemId, price } = validate(productSchema, req.body);
  res.status(201).json(await registerBuybackProduct(itemId, price));
};
