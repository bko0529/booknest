import { Router } from "express";
import { requireLogin } from "../../middlewares/auth.ts";
import { deleteListingDraft, getListingDrafts, postListingDrafts } from "./listing-drafts.controller.ts";

// 내 판매 준비 목록 (FR-MK-22)
export const listingDraftsRouter = Router();
listingDraftsRouter.use(requireLogin);
listingDraftsRouter.get("/", getListingDrafts);
listingDraftsRouter.post("/", postListingDrafts);
listingDraftsRouter.delete("/:bookId", deleteListingDraft);
