import { Router } from "express";
import { requireLogin } from "../../middlewares/auth.ts";
import { getMyOffers, getReceivedOffers, postAccept, postOffer, postReject } from "./price-offers.controller.ts";

// /api/products 아래에 연결한다.
export const productOffersRouter = Router();
productOffersRouter.post("/:id/offers", requireLogin, postOffer);

// /api/price-offers 아래에 연결한다.
export const priceOffersRouter = Router();
priceOffersRouter.use(requireLogin);
priceOffersRouter.get("/", getMyOffers);
priceOffersRouter.get("/received", getReceivedOffers);
priceOffersRouter.post("/:id/accept", postAccept);
priceOffersRouter.post("/:id/reject", postReject);
