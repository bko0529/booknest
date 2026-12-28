import { Router } from "express";
import { requireLogin } from "../../middlewares/auth.ts";
import { getMySales, getMySettlements } from "./settlements.controller.ts";

// 판매 회원의 판매 내역과 정산 내역 (FR-MK-11)
export const salesRouter = Router();
salesRouter.get("/", requireLogin, getMySales);

export const settlementsRouter = Router();
settlementsRouter.get("/", requireLogin, getMySettlements);
