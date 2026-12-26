import type { RequestHandler } from "express";
import { z } from "zod";
import { validate } from "../../validate.ts";
import { getSellerPage } from "./sellers.service.ts";

const idError = "판매자 번호를 확인해 주세요.";
const idSchema = z.coerce.number(idError).int(idError).positive(idError);
const pageSchema = z.object({ page: z.coerce.number().int().min(1).max(100_000).catch(1) });

export const getSellerById: RequestHandler = async (req, res) => {
  res.json(await getSellerPage(validate(idSchema, req.params.id), validate(pageSchema, req.query).page));
};
