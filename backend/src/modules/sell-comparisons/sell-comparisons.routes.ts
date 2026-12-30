import { Router } from "express";
import { requireLogin } from "../../middlewares/auth.ts";
import { getSellComparison } from "./sell-comparisons.controller.ts";

export const sellComparisonsRouter = Router();
sellComparisonsRouter.get("/", requireLogin, getSellComparison);
