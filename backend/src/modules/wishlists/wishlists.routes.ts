import { Router } from "express";
import { requireLogin } from "../../middlewares/auth.ts";
import { deleteWishById, getWish, getWishlist, postWish, putTargetPrice } from "./wishlists.controller.ts";

export const wishlistsRouter = Router();

wishlistsRouter.use(requireLogin);
wishlistsRouter.get("/", getWishlist);
wishlistsRouter.post("/", postWish);
wishlistsRouter.get("/:bookId", getWish);
wishlistsRouter.put("/:bookId/target-price", putTargetPrice);
wishlistsRouter.delete("/:bookId", deleteWishById);
