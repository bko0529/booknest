import { Router } from "express";
import { requireLogin } from "../../middlewares/auth.ts";
import {
  getAnyMemberProduct,
  getHiddenProducts,
  getReportedProducts,
  postDismiss,
  postHide,
  postReport,
  postUnhide,
} from "./product-reports.controller.ts";

// /api/products 아래에 연결한다.
export const productReportsRouter = Router();
productReportsRouter.post("/:id/reports", requireLogin, postReport);

// app.ts에서 관리자 확인을 거친 뒤 /api/admin 아래에 연결한다.
export const adminProductReportsRouter = Router();
adminProductReportsRouter.get("/reported-products", getReportedProducts);
adminProductReportsRouter.get("/hidden-products", getHiddenProducts);
adminProductReportsRouter.get("/member-products/:id", getAnyMemberProduct);
adminProductReportsRouter.post("/member-products/:id/hide", postHide);
adminProductReportsRouter.post("/member-products/:id/unhide", postUnhide);
adminProductReportsRouter.post("/member-products/:id/dismiss-reports", postDismiss);
