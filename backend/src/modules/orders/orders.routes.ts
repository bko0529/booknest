import { Router } from "express";
import { requireLogin } from "../../middlewares/auth.ts";
import { getOrderPreview } from "./order-preview.controller.ts";

// 주문을 만들지 않고 결제할 금액만 알려준다.
export const orderPreviewsRouter = Router();

orderPreviewsRouter.get("/", requireLogin, getOrderPreview);
