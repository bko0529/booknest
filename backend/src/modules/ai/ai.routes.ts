import { Router } from "express";
import { requireLogin } from "../../middlewares/auth.ts";
import { receiveImages } from "../../middlewares/images.ts";
import { MAX_AI_PHOTOS } from "./ai-photos.service.ts";
import { postAiDescription, postAiGrade, postRecommendation, postShelfPhoto } from "./ai.controller.ts";

// 사진은 AI에 물어볼 때만 쓰고 저장하지 않는다.
export const aiDescriptionsRouter = Router();
aiDescriptionsRouter.post("/", requireLogin, receiveImages(MAX_AI_PHOTOS), postAiDescription);

// 판매 회원과 매입을 검수하는 관리자가 함께 쓴다.
export const aiGradesRouter = Router();
aiGradesRouter.post("/", requireLogin, receiveImages(MAX_AI_PHOTOS), postAiGrade);

// 책장 사진은 한 장만 받는다 (FR-MK-22).
export const shelfPhotosRouter = Router();
shelfPhotosRouter.post("/", requireLogin, receiveImages(1), postShelfPhoto);

export const bookRecommendationsRouter = Router();
bookRecommendationsRouter.post("/", requireLogin, postRecommendation);
