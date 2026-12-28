import { Router } from "express";
import { getAdminSalesReport } from "./sales-reports.controller.ts";

// 관리자 판매 현황 (FR-MF-11). app.ts에서 관리자 권한을 확인한다.
export const adminSalesReportsRouter = Router();
adminSalesReportsRouter.get("/sales-reports", getAdminSalesReport);
