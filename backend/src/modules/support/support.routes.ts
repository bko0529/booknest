import { Router } from "express";
import { requireLogin } from "../../middlewares/auth.ts";
import { receiveImages, sendImage } from "../../middlewares/images.ts";
import { deleteFaqById, getFaqs, postFaq, putFaq } from "./faqs.controller.ts";
import {
  checkImage,
  deleteInquiryById,
  getAllInquiries,
  getAnyInquiry,
  getInquiryTargets,
  getMyInquiries,
  getMyInquiryById,
  postAnswer,
  postInquiry,
  putInquiry,
} from "./inquiries.controller.ts";
import { INQUIRY_IMAGES } from "./inquiries.service.ts";

// 자주 묻는 질문은 로그인하지 않아도 볼 수 있다 (FR-CS-01).
export const faqsRouter = Router();
faqsRouter.get("/", getFaqs);

// 내 문의 (FR-CS-02, FR-CS-03)
export const inquiriesRouter = Router();
inquiriesRouter.use(requireLogin);
inquiriesRouter.get("/", getMyInquiries);
inquiriesRouter.post("/", receiveImages(), postInquiry);
inquiriesRouter.get("/:id", getMyInquiryById);
inquiriesRouter.put("/:id", receiveImages(), putInquiry);
inquiriesRouter.delete("/:id", deleteInquiryById);

// 문의에 첨부할 수 있는 내 주문과 매입 신청
export const inquiryTargetsRouter = Router();
inquiryTargetsRouter.get("/", requireLogin, getInquiryTargets);

// 사진은 문의한 회원과 관리자만 볼 수 있다.
export const inquiryImagesRouter = Router();
inquiryImagesRouter.get("/:name", requireLogin, checkImage, sendImage(INQUIRY_IMAGES, "private, no-store"));

// app.ts에서 관리자 확인을 거친 뒤 /api/admin 아래에 연결한다 (FR-CS-01, FR-CS-04, FR-CS-05).
export const adminSupportRouter = Router();
adminSupportRouter.post("/faqs", postFaq);
adminSupportRouter.put("/faqs/:id", putFaq);
adminSupportRouter.delete("/faqs/:id", deleteFaqById);
adminSupportRouter.get("/inquiries", getAllInquiries);
adminSupportRouter.get("/inquiries/:id", getAnyInquiry);
adminSupportRouter.post("/inquiries/:id/answer", postAnswer);
