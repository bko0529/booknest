import { Router } from "express";
import { requireLogin } from "../../middlewares/auth.ts";
import { receiveImages, sendImage } from "../../middlewares/images.ts";
import {
  deleteReviewByAdmin,
  deleteReviewById,
  getBookReviews,
  getMine,
  postReview,
  putReview,
} from "./reviews.controller.ts";
import { REVIEW_IMAGES } from "./reviews.service.ts";

// /api/books 아래에 연결한다.
export const bookReviewsRouter = Router();
bookReviewsRouter.get("/:id/reviews", getBookReviews);
bookReviewsRouter.get("/:id/reviews/mine", requireLogin, getMine);
bookReviewsRouter.post("/:id/reviews", requireLogin, receiveImages(), postReview);

export const reviewsRouter = Router();
reviewsRouter.put("/:id", requireLogin, receiveImages(), putReview);
reviewsRouter.delete("/:id", requireLogin, deleteReviewById);

// 리뷰 사진은 누구나 볼 수 있다. 지운 사진이 계속 보이지 않게 브라우저가 매번 서버에 확인한다.
export const reviewImagesRouter = Router();
reviewImagesRouter.get("/:name", sendImage(REVIEW_IMAGES, "no-cache"));

// app.ts에서 관리자 확인을 거친 뒤 /api/admin 아래에 연결한다.
export const adminReviewsRouter = Router();
adminReviewsRouter.delete("/reviews/:id", deleteReviewByAdmin);
