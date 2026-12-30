import type { RequestHandler } from "express";
import { z } from "zod";
import { keepImageUrls, readImages } from "../../middlewares/images.ts";
import { validate } from "../../validate.ts";
import { isbn } from "../books/books.schema.ts";
import { GRADES } from "../books/search-books.repository.ts";
import {
  deleteProduct,
  editProduct,
  findMine,
  listMine,
  recentTrades,
  registerProduct,
  sellerStatus,
} from "./member-products.service.ts";

const idError = "상품 번호를 확인해 주세요.";
const idSchema = z.coerce.number(idError).int(idError).positive(idError);
const pageSchema = z.object({ page: z.coerce.number().int().min(1).max(100_000).catch(1) });
const descriptionError = "상태 설명을 입력해 주세요.";
const priceError = "판매가를 100원 단위로 입력해 주세요.";
const shippingError = "배송비를 0원부터 4,000원까지 입력해 주세요.";

// 사진과 함께 보내는 값은 모두 글자로 온다.
const productSchema = z.object(
  {
    grade: z.enum(GRADES, "등급을 선택해 주세요."),
    description: z
      .string(descriptionError)
      .trim()
      .min(1, descriptionError)
      .max(500, "상태 설명은 500자까지 입력할 수 있습니다."),
    // 입력하지 않아도 된다. 한 줄이므로 줄바꿈은 빈칸으로 바꾼다 (FR-MK-15).
    ownerNote: z
      .string("한 줄을 확인해 주세요.")
      .transform((value) => value.replace(/\s+/g, " ").trim())
      .pipe(z.string().max(100, "한 줄은 100자까지 입력할 수 있습니다."))
      .transform((value) => value || null)
      .nullable()
      .default(null),
    price: z.string(priceError).regex(/^[1-9]\d{0,5}00$/, priceError).transform(Number),
    shippingFee: z
      .string(shippingError)
      .regex(/^\d{1,4}$/, shippingError)
      .transform(Number)
      .pipe(z.number().max(4000, shippingError)),
    // 보내지 않으면 받지 않는다 (FR-MK-17).
    acceptsOffers: z
      .enum(["true", "false"], "가격 제안을 받을지 확인해 주세요.")
      .default("false")
      .transform((value) => value === "true"),
  },
  "판매할 상품의 정보를 입력해 주세요.",
);
const newProductSchema = productSchema.extend({ isbn });
const editSchema = productSchema.extend({ keepImageUrls });

export const getSellerStatus: RequestHandler = async (_req, res) => {
  res.json(await sellerStatus(res.locals.user.id));
};

export const getMyProducts: RequestHandler = async (req, res) => {
  res.json(await listMine(res.locals.user.id, validate(pageSchema, req.query).page));
};

export const getMyProduct: RequestHandler = async (req, res) => {
  res.json(await findMine(res.locals.user.id, validate(idSchema, req.params.id)));
};

export const postProduct: RequestHandler = async (req, res) => {
  const input = validate(newProductSchema, req.body);
  res.status(201).json(await registerProduct(res.locals.user.id, input, readImages(req)));
};

export const putProduct: RequestHandler = async (req, res) => {
  const id = validate(idSchema, req.params.id);
  await editProduct(res.locals.user.id, id, validate(editSchema, req.body), readImages(req));
  res.status(204).end();
};

export const deleteProductById: RequestHandler = async (req, res) => {
  await deleteProduct(res.locals.user.id, validate(idSchema, req.params.id));
  res.status(204).end();
};

export const getRecentTrades: RequestHandler = async (req, res) => {
  res.json(await recentTrades(validate(isbn, req.query.isbn)));
};
