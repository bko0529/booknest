import type { RequestHandler } from "express";
import { z } from "zod";
import { validate } from "../../validate.ts";
import { recipient, recipientPhone } from "../addresses/addresses.schema.ts";
import { cancelItem, getCancelPreview } from "./order-cancel.service.ts";
import { confirmItem } from "./order-confirm.service.ts";
import { getOrderDetail, getOrderHistory } from "./order-history.service.ts";
import { orderLines } from "./orders.schema.ts";
import { rateSeller } from "./seller-rating.service.ts";
import { cancelOrderPayment, createOrder, payOrder } from "./orders.service.ts";

const addressError = "배송지를 선택해 주세요.";
const keyError = "결제 정보를 확인해 주세요.";
const orderId = z.coerce.number("주문 번호를 확인해 주세요.").int().positive("주문 번호를 확인해 주세요.");
const itemError = "주문 상품 번호를 확인해 주세요.";
const orderItemId = z.coerce.number(itemError).int(itemError).positive(itemError);
const orderSchema = z.object(
  {
    items: orderLines,
    point: z.int("적립금을 숫자로 입력해 주세요.").min(0, "적립금을 확인해 주세요.").default(0),
    addressId: z.int(addressError).positive(addressError),
    recipient,
    phone: recipientPhone,
    deliveryMessage: z
      .string("배송 요청사항을 확인해 주세요.")
      .trim()
      .max(50, "배송 요청사항은 50자까지 입력할 수 있습니다.")
      .default("")
      .transform((value) => value || null),
  },
  "주문 정보를 입력해 주세요.",
);
const pageSchema = z.object({ page: z.coerce.number().int().min(1).max(100_000).catch(1) });
const ratingError = "평점을 1점부터 5점까지 선택해 주세요.";
const sellerError = "판매자 번호를 확인해 주세요.";
const ratingSchema = z.object(
  {
    sellerId: z.int(sellerError).positive(sellerError),
    rating: z.int(ratingError).min(1, ratingError).max(5, ratingError),
  },
  ratingError,
);
const paySchema = z.object({ paymentKey: z.string(keyError).regex(/^[\w-]{1,200}$/, keyError) }, keyError);

export const postOrder: RequestHandler = async (req, res) => {
  res.status(201).json(await createOrder(res.locals.user.id, validate(orderSchema, req.body)));
};

export const getOrders: RequestHandler = async (req, res) => {
  res.json(await getOrderHistory(res.locals.user.id, validate(pageSchema, req.query).page));
};

export const getOrderById: RequestHandler = async (req, res) => {
  res.json(await getOrderDetail(res.locals.user.id, validate(orderId, req.params.id)));
};

export const postPay: RequestHandler = async (req, res) => {
  const id = validate(orderId, req.params.id);
  res.json(await payOrder(res.locals.user.id, id, validate(paySchema, req.body).paymentKey));
};

export const postCancelPayment: RequestHandler = async (req, res) => {
  await cancelOrderPayment(res.locals.user.id, validate(orderId, req.params.id));
  res.status(204).end();
};

export const postSellerRating: RequestHandler = async (req, res) => {
  const id = validate(orderId, req.params.id);
  const { sellerId, rating } = validate(ratingSchema, req.body);
  await rateSeller(res.locals.user.id, id, sellerId, rating);
  res.status(204).end();
};

export const getItemCancelPreview: RequestHandler = async (req, res) => {
  res.json(await getCancelPreview(res.locals.user.id, validate(orderItemId, req.params.id)));
};

export const postItemCancel: RequestHandler = async (req, res) => {
  res.json(await cancelItem(res.locals.user.id, validate(orderItemId, req.params.id)));
};

export const postItemConfirm: RequestHandler = async (req, res) => {
  res.json(await confirmItem(res.locals.user.id, validate(orderItemId, req.params.id)));
};
