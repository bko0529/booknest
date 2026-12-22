import { Router } from "express";
import { getTerms } from "./terms.controller.ts";

export const termsRouter = Router();

termsRouter.get("/", getTerms);
