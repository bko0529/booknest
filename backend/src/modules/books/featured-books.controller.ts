import type { RequestHandler } from "express";
import { getFeaturedBooks } from "./featured-books.service.ts";

export const getFeatured: RequestHandler = async (_req, res) => {
  res.json(await getFeaturedBooks());
};
