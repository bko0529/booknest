import type { RequestHandler } from "express";
import { z } from "zod";
import { validate } from "../../validate.ts";
import { integer, MAX_STOCK } from "../books/books.schema.ts";
import { deleteCartItem } from "./cart.repository.ts";
import { addToCart, changeQuantity, getCart } from "./cart.service.ts";

const productId = z.coerce.number("상품 번호를 확인해 주세요.").int().positive("상품 번호를 확인해 주세요.");
const quantity = integer("수량을", 1, MAX_STOCK);
const addSchema = z.object({ productId, quantity: quantity.default(1) }, "상품 번호를 확인해 주세요.");
const quantitySchema = z.object({ quantity }, "수량을 확인해 주세요.");
// 예: ?selected=1,2. 빈 값이면 아무것도 선택하지 않은 것이다.
const cartQuerySchema = z.object({
  selected: z
    .string("선택한 상품을 확인해 주세요.")
    .regex(/^(\d+(,\d+)*)?$/, "선택한 상품을 확인해 주세요.")
    .transform((value) => (value ? value.split(",").map(Number) : []))
    .optional(),
});

export const getCartItems: RequestHandler = async (req, res) => {
  res.json(await getCart(res.locals.user.id, validate(cartQuerySchema, req.query).selected));
};

export const postCartItem: RequestHandler = async (req, res) => {
  const input = validate(addSchema, req.body);
  await addToCart(res.locals.user.id, input.productId, input.quantity);
  res.status(204).end();
};

export const patchCartItem: RequestHandler = async (req, res) => {
  const id = validate(productId, req.params.productId);
  await changeQuantity(res.locals.user.id, id, validate(quantitySchema, req.body).quantity);
  res.status(204).end();
};

export const deleteCartItemById: RequestHandler = async (req, res) => {
  await deleteCartItem(res.locals.user.id, validate(productId, req.params.productId));
  res.status(204).end();
};
