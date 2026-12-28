import { Router } from "express";
import { requireLogin } from "../../middlewares/auth.ts";
import { receiveImages, sendImage } from "../../middlewares/images.ts";
import {
  checkDisputeImage,
  getAllDisputes,
  getAnyDispute,
  getDisputeById,
  getItemDisputePreview,
  postItemDispute,
  postRefund,
  postReply,
  postRestrictSeller,
  postReturnShipment,
  postSettle,
} from "./disputes.controller.ts";
import { DISPUTE_IMAGES, MAX_DISPUTE_IMAGES } from "./disputes.service.ts";

// /api/order-items 아래에 연결한다.
export const itemDisputesRouter = Router();
itemDisputesRouter.get("/:id/dispute-preview", requireLogin, getItemDisputePreview);
itemDisputesRouter.post("/:id/disputes", requireLogin, receiveImages(MAX_DISPUTE_IMAGES), postItemDispute);

// 신고한 회원과 판매 회원이 쓴다.
export const disputesRouter = Router();
disputesRouter.use(requireLogin);
disputesRouter.get("/:id", getDisputeById);
disputesRouter.post("/:id/reply", receiveImages(MAX_DISPUTE_IMAGES), postReply);
disputesRouter.post("/:id/return-shipment", postReturnShipment);

// 사진은 그 분쟁의 두 회원과 관리자만 볼 수 있다.
export const disputeImagesRouter = Router();
disputeImagesRouter.get("/:name", requireLogin, checkDisputeImage, sendImage(DISPUTE_IMAGES, "private, no-store"));

// app.ts에서 관리자 확인을 거친 뒤 /api/admin 아래에 연결한다.
export const adminDisputesRouter = Router();
adminDisputesRouter.get("/disputes", getAllDisputes);
adminDisputesRouter.get("/disputes/:id", getAnyDispute);
adminDisputesRouter.post("/disputes/:id/refund", postRefund);
adminDisputesRouter.post("/disputes/:id/settle", postSettle);
adminDisputesRouter.post("/disputes/:id/restrict-seller", postRestrictSeller);
