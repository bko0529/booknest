import { Router } from "express";
import { optionalLogin, requireLogin } from "../../middlewares/auth.ts";
import {
  deleteQuestion,
  deleteQuestionByAdmin,
  getQuestions,
  postAnswer,
  postQuestion,
} from "./product-questions.controller.ts";

// /api/products 아래에 연결한다.
export const productQuestionsRouter = Router();
productQuestionsRouter.get("/:id/questions", optionalLogin, getQuestions);
productQuestionsRouter.post("/:id/questions", requireLogin, postQuestion);

// /api/product-questions 아래에 연결한다.
export const questionsRouter = Router();
questionsRouter.use(requireLogin);
questionsRouter.post("/:id/answer", postAnswer);
questionsRouter.delete("/:id", deleteQuestion);

// app.ts에서 관리자 확인을 거친 뒤 /api/admin 아래에 연결한다.
export const adminProductQuestionsRouter = Router();
adminProductQuestionsRouter.delete("/product-questions/:id", deleteQuestionByAdmin);
