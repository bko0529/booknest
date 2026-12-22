import type { RequestHandler } from "express";
import { terms } from "./terms.data.ts";

export const getTerms: RequestHandler = (_req, res) => {
  res.json({ terms });
};
