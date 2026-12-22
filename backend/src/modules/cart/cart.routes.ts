import { Router } from "express";
import { requireLogin } from "../../middlewares/auth.ts";
import { deleteCartItemById, getCartItems, patchCartItem, postCartItem } from "./cart.controller.ts";

export const cartRouter = Router();

cartRouter.use(requireLogin);
cartRouter.get("/", getCartItems);
cartRouter.post("/", postCartItem);
cartRouter.patch("/:productId", patchCartItem);
cartRouter.delete("/:productId", deleteCartItemById);
