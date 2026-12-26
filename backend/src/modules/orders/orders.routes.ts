import { Router } from "express";
import { requireLogin } from "../../middlewares/auth.ts";
import { getOrderPreview } from "./order-preview.controller.ts";
import {
  getItemCancelPreview,
  getOrderById,
  getOrders,
  postCancelPayment,
  postItemCancel,
  postItemConfirm,
  postOrder,
  postPay,
  postSellerRating,
} from "./orders.controller.ts";

// 주문을 만들지 않고 결제할 금액만 알려준다.
export const orderPreviewsRouter = Router();

orderPreviewsRouter.get("/", requireLogin, getOrderPreview);

export const ordersRouter = Router();

ordersRouter.use(requireLogin);
ordersRouter.post("/", postOrder);
ordersRouter.get("/", getOrders);
ordersRouter.get("/:id", getOrderById);
ordersRouter.post("/:id/pay", postPay);
ordersRouter.post("/:id/cancel-payment", postCancelPayment);
ordersRouter.post("/:id/seller-ratings", postSellerRating);

// 취소, 반품, 구매확정은 주문이 아니라 주문한 상품마다 한다.
export const orderItemsRouter = Router();

orderItemsRouter.use(requireLogin);
orderItemsRouter.get("/:id/cancel-preview", getItemCancelPreview);
orderItemsRouter.post("/:id/cancel", postItemCancel);
orderItemsRouter.post("/:id/confirm", postItemConfirm);
