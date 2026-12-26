import { Router } from "express";
import { getSellerById } from "./sellers.controller.ts";

// 로그인하지 않아도 볼 수 있다.
export const sellersRouter = Router();
sellersRouter.get("/:id", getSellerById);
