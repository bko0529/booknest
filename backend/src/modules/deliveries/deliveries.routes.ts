import { Router } from "express";
import { getCarriers, getDeliveries, postPrepare, postShip } from "./deliveries.controller.ts";

export const carriersRouter = Router();
carriersRouter.get("/", getCarriers);

// app.ts에서 관리자 확인을 거친 뒤 /api/admin 아래에 연결한다.
export const adminDeliveriesRouter = Router();
adminDeliveriesRouter.get("/deliveries", getDeliveries);
adminDeliveriesRouter.post("/deliveries/:id/prepare", postPrepare);
adminDeliveriesRouter.post("/deliveries/:id/ship", postShip);
