import { Router } from "express";
import { requireLogin } from "../../middlewares/auth.ts";
import { getBuybackPrices, getBuybackQuote, putBuybackPrices } from "./buyback-prices.controller.ts";

// 북네스트에 팔 때 받을 금액 (FR-BB-01)
export const buybackQuotesRouter = Router();
buybackQuotesRouter.get("/", requireLogin, getBuybackQuote);

// app.ts에서 관리자 확인을 거친 뒤 /api/admin 아래에 연결한다.
export const adminBuybacksRouter = Router();
adminBuybacksRouter.get("/buyback-prices", getBuybackPrices);
adminBuybacksRouter.put("/buyback-prices/:isbn", putBuybackPrices);
