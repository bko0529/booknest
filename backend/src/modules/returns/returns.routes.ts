import { Router } from "express";
import { requireLogin } from "../../middlewares/auth.ts";
import { receiveImages, sendImage } from "../../middlewares/images.ts";
import {
  getCanceled,
  getItemReturnPreview,
  getReturnRequest,
  getReturnRequests,
  postApprove,
  postComplete,
  postItemReturn,
  postReject,
} from "./returns.controller.ts";
import { RETURN_IMAGES } from "./returns.service.ts";

// /api/order-items 아래에 연결한다.
export const itemReturnsRouter = Router();
itemReturnsRouter.get("/:id/return-preview", requireLogin, getItemReturnPreview);
itemReturnsRouter.post("/:id/return-requests", requireLogin, receiveImages(), postItemReturn);

// app.ts에서 관리자 확인을 거친 뒤 /api/admin 아래에 연결한다.
export const adminReturnsRouter = Router();
adminReturnsRouter.get("/canceled-items", getCanceled);
adminReturnsRouter.get("/return-requests", getReturnRequests);
adminReturnsRouter.get("/return-requests/:id", getReturnRequest);
adminReturnsRouter.post("/return-requests/:id/approve", postApprove);
adminReturnsRouter.post("/return-requests/:id/reject", postReject);
adminReturnsRouter.post("/return-requests/:id/complete", postComplete);
// 회원이 보낸 사진은 관리자만 볼 수 있다.
adminReturnsRouter.get("/return-images/:name", sendImage(RETURN_IMAGES, "private, no-store"));
