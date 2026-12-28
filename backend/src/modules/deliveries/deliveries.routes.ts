import { Router } from "express";
import { requireLogin } from "../../middlewares/auth.ts";
import {
  getCarriers,
  getMyDeliveries,
  getOurDeliveries,
  postPrepare,
  postShipMine,
  postShipOurs,
} from "./deliveries.controller.ts";

export const carriersRouter = Router();
carriersRouter.get("/", getCarriers);

// 판매 회원이 자기가 판 상품을 보낸다 (FR-MK-03, FR-MK-04).
export const deliveriesRouter = Router();
deliveriesRouter.use(requireLogin);
deliveriesRouter.get("/", getMyDeliveries);
deliveriesRouter.post("/:id/ship", postShipMine);

// app.ts에서 관리자 확인을 거친 뒤 /api/admin 아래에 연결한다.
export const adminDeliveriesRouter = Router();
adminDeliveriesRouter.get("/deliveries", getOurDeliveries);
adminDeliveriesRouter.post("/deliveries/:id/prepare", postPrepare);
adminDeliveriesRouter.post("/deliveries/:id/ship", postShipOurs);
