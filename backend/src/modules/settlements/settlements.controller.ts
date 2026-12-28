import type { RequestHandler } from "express";
import { z } from "zod";
import { validate } from "../../validate.ts";
import { SETTLEMENT_STATUSES } from "./settlements.repository.ts";
import { getSales, getSettlements } from "./settlements.service.ts";

const pageSchema = z.object({ page: z.coerce.number().int().min(1).max(100_000).catch(1) });
const settlementsSchema = pageSchema.extend({ status: z.enum(SETTLEMENT_STATUSES).catch("SCHEDULED") });

export const getMySales: RequestHandler = async (req, res) => {
  res.json(await getSales(res.locals.user.id, validate(pageSchema, req.query).page));
};

export const getMySettlements: RequestHandler = async (req, res) => {
  const { status, page } = validate(settlementsSchema, req.query);
  res.json(await getSettlements(res.locals.user.id, status, page));
};
