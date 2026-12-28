import type { RequestHandler } from "express";
import { z } from "zod";
import { validate } from "../../validate.ts";
import { isbn } from "../books/books.schema.ts";
import { GRADES } from "../books/search-books.repository.ts";
import { cancelRequest, createRequest, getRequest, listRequests } from "./buyback-requests.service.ts";

const itemsError = "팔 도서를 신청 목록에 담아 주세요.";
const addressError = "수거 주소를 선택해 주세요.";
const requestSchema = z.object(
  {
    items: z
      .array(
        z.object({ isbn, grade: z.enum(GRADES, "등급을 선택해 주세요."), price: z.int("매입가를 확인해 주세요.") }, itemsError),
        itemsError,
      )
      .min(1, itemsError)
      .max(30, "한 번에 30권까지 신청할 수 있습니다."),
    addressId: z.int(addressError).positive(addressError),
    payoutMethod: z.enum(["CASH", "POINT"], "정산 방법을 선택해 주세요."),
  },
  "매입 신청 정보를 입력해 주세요.",
);
export const pageSchema = z.object({ page: z.coerce.number().int().min(1).max(100_000).catch(1) });
export const requestId = z.coerce.number("신청 번호를 확인해 주세요.").int().positive("신청 번호를 확인해 주세요.");

export const postBuybackRequest: RequestHandler = async (req, res) => {
  res.status(201).json(await createRequest(res.locals.user.id, validate(requestSchema, req.body)));
};

export const getBuybackRequests: RequestHandler = async (req, res) => {
  res.json(await listRequests(res.locals.user.id, validate(pageSchema, req.query).page));
};

export const getBuybackRequest: RequestHandler = async (req, res) => {
  res.json(await getRequest(res.locals.user.id, validate(requestId, req.params.id)));
};

export const postBuybackCancel: RequestHandler = async (req, res) => {
  await cancelRequest(res.locals.user.id, validate(requestId, req.params.id));
  res.status(204).end();
};
