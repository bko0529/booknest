import { Router } from "express";
import { requireLogin } from "../../middlewares/auth.ts";
import { getCombination, postCombination } from "./cart-combinations.controller.ts";

// 제일 싼 조합 찾기 (FR-OR-11). GET은 찾기만 하고, POST가 장바구니를 바꾼다.
export const cartCombinationsRouter = Router();
cartCombinationsRouter.use(requireLogin);
cartCombinationsRouter.get("/", getCombination);
cartCombinationsRouter.post("/", postCombination);
