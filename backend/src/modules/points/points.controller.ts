import type { RequestHandler } from "express";
import { z } from "zod";
import { validate } from "../../validate.ts";
import { getPointHistories } from "./points.service.ts";

const pageSchema = z.object({ page: z.coerce.number().int().min(1).max(100_000).catch(1) });

export const getHistories: RequestHandler = async (req, res) => {
  res.json(await getPointHistories(res.locals.user.id, validate(pageSchema, req.query).page));
};
