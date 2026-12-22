import type { RequestHandler } from "express";
import { z } from "zod";
import { searchAddresses } from "../../external/address.ts";
import { validate } from "../../validate.ts";
import { text } from "../books/books.schema.ts";
import { deleteAddress, findAddresses } from "./addresses.repository.ts";
import { addAddress, editAddress } from "./addresses.service.ts";

const lookUp = "우편번호를 조회해 주세요.";
const addressId = z.coerce.number("배송지 번호를 확인해 주세요.").int().positive("배송지 번호를 확인해 주세요.");
const addressSchema = z.object(
  {
    recipient: text("수령인 이름을", 50),
    // 휴대전화가 아닌 번호로도 받을 수 있다. 예: 02-123-4567
    phone: z
      .string("연락처를 입력해 주세요.")
      .transform((value) => value.replace(/[\s-]/g, ""))
      .pipe(z.string().regex(/^0\d{8,10}$/, "연락처를 확인해 주세요.")),
    zipcode: z.string(lookUp).regex(/^\d{5}$/, lookUp),
    address: z.string(lookUp).trim().min(1, lookUp).max(200, "주소를 확인해 주세요."),
    addressDetail: text("상세 주소를", 200),
    isDefault: z.boolean("기본 배송지 여부를 확인해 주세요.").default(false),
  },
  "배송지를 입력해 주세요.",
);
const searchSchema = z.object({
  query: z
    .string("찾을 주소를 입력해 주세요.")
    .trim()
    .min(2, "찾을 주소를 2자 이상 입력해 주세요.")
    .max(100, "찾을 주소를 100자까지 입력할 수 있습니다."),
});

export const getAddresses: RequestHandler = async (_req, res) => {
  res.json({ addresses: await findAddresses(res.locals.user.id) });
};

export const postAddress: RequestHandler = async (req, res) => {
  res.status(201).json({ id: await addAddress(res.locals.user.id, validate(addressSchema, req.body)) });
};

export const putAddress: RequestHandler = async (req, res) => {
  const id = validate(addressId, req.params.id);
  await editAddress(res.locals.user.id, id, validate(addressSchema, req.body));
  res.status(204).end();
};

export const deleteAddressById: RequestHandler = async (req, res) => {
  await deleteAddress(res.locals.user.id, validate(addressId, req.params.id));
  res.status(204).end();
};

export const getAddressLookups: RequestHandler = async (req, res) => {
  res.json({ results: await searchAddresses(validate(searchSchema, req.query).query) });
};
