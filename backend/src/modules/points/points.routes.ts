import { Router } from "express";
import { requireLogin } from "../../middlewares/auth.ts";
import { getHistories } from "./points.controller.ts";

export const pointHistoriesRouter = Router();

pointHistoriesRouter.get("/", requireLogin, getHistories);
