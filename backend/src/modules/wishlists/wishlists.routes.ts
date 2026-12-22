import { Router } from "express";
import { requireLogin } from "../../middlewares/auth.ts";
import { deleteWishById, getWish, getWishlist, postWish } from "./wishlists.controller.ts";

export const wishlistsRouter = Router();

wishlistsRouter.use(requireLogin);
wishlistsRouter.get("/", getWishlist);
wishlistsRouter.post("/", postWish);
wishlistsRouter.get("/:bookId", getWish);
wishlistsRouter.delete("/:bookId", deleteWishById);
