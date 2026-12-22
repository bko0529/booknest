import { Router } from "express";
import { requireLogin } from "../../middlewares/auth.ts";
import { receiveImages } from "../../middlewares/images.ts";
import {
  getCanceled,
  getItemReturnPreview,
  getReturnImage,
  getReturnRequest,
  getReturnRequests,
  postApprove,
  postComplete,
  postItemReturn,
  postReject,
} from "./returns.controller.ts";

// /api/order-items 아래에 연결한다.
export const itemReturnsRouter = Router();
itemReturnsRouter.get("/:id/return-preview", requireLogin, getItemReturnPreview);
itemReturnsRouter.post("/:id/return-requests", requireLogin, receiveImages, postItemReturn);

// app.ts에서 관리자 확인을 거친 뒤 /api/admin 아래에 연결한다.
export const adminReturnsRouter = Router();
adminReturnsRouter.get("/canceled-items", getCanceled);
adminReturnsRouter.get("/return-requests", getReturnRequests);
adminReturnsRouter.get("/return-requests/:id", getReturnRequest);
adminReturnsRouter.post("/return-requests/:id/approve", postApprove);
adminReturnsRouter.post("/return-requests/:id/reject", postReject);
adminReturnsRouter.post("/return-requests/:id/complete", postComplete);
adminReturnsRouter.get("/return-images/:name", getReturnImage);
