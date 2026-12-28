import { Router } from "express";
import { requireLogin } from "../../middlewares/auth.ts";
import {
  getAdminBuyback,
  getAdminBuybacks,
  postBuybackReply,
  postInspection,
  postInspectionStart,
} from "./buyback-inspections.controller.ts";
import { getBuybackPrices, getBuybackQuote, putBuybackPrices } from "./buyback-prices.controller.ts";
import { getWaitingItems, postBuybackProduct } from "./buyback-products.controller.ts";
import {
  getBuybackRequest,
  getBuybackRequests,
  postBuybackCancel,
  postBuybackRequest,
} from "./buyback-requests.controller.ts";

// 북네스트에 팔 때 받을 금액 (FR-BB-01)
export const buybackQuotesRouter = Router();
buybackQuotesRouter.get("/", requireLogin, getBuybackQuote);

// 내 매입 신청 (FR-BB-02 ~ FR-BB-05, FR-BB-07)
export const buybackRequestsRouter = Router();
buybackRequestsRouter.use(requireLogin);
buybackRequestsRouter.post("/", postBuybackRequest);
buybackRequestsRouter.get("/", getBuybackRequests);
buybackRequestsRouter.get("/:id", getBuybackRequest);
buybackRequestsRouter.post("/:id/cancel", postBuybackCancel);
buybackRequestsRouter.post("/:id/reply", postBuybackReply);

// app.ts에서 관리자 확인을 거친 뒤 /api/admin 아래에 연결한다.
export const adminBuybacksRouter = Router();
adminBuybacksRouter.get("/buyback-prices", getBuybackPrices);
adminBuybacksRouter.put("/buyback-prices/:isbn", putBuybackPrices);
adminBuybacksRouter.get("/buyback-requests", getAdminBuybacks);
adminBuybacksRouter.get("/buyback-requests/:id", getAdminBuyback);
adminBuybacksRouter.post("/buyback-requests/:id/start-inspection", postInspectionStart);
adminBuybacksRouter.post("/buyback-requests/:id/inspection", postInspection);
// 매입한 책을 직매입 중고 상품으로 등록 (FR-BB-09)
adminBuybacksRouter.get("/buyback-products/waiting", getWaitingItems);
adminBuybacksRouter.post("/buyback-products", postBuybackProduct);
