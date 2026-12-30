import { Router } from "express";
import { requireLogin } from "../../middlewares/auth.ts";
import { getAiConsent, putAiConsent } from "../ai/ai.controller.ts";
import { getMyBundleDiscount, putMyBundleDiscount } from "../bundle-discounts/bundle-discounts.controller.ts";
import { getAccount, getBanks, putAccount } from "./settlement-account.controller.ts";
import { getMe, patchPassword, patchPhone, postUser } from "./users.controller.ts";
import { deleteMe, getBlockers, requireMember } from "./withdrawal.controller.ts";

export const usersRouter = Router();

usersRouter.post("/", postUser);
usersRouter.get("/me", requireLogin, getMe);
usersRouter.delete("/me", requireLogin, requireMember, deleteMe);
usersRouter.get("/me/withdrawal-blockers", requireLogin, requireMember, getBlockers);
usersRouter.patch("/me/password", requireLogin, patchPassword);
usersRouter.patch("/me/phone", requireLogin, patchPhone);
usersRouter.get("/me/settlement-account", requireLogin, getAccount);
usersRouter.put("/me/settlement-account", requireLogin, putAccount);
usersRouter.get("/me/ai-consent", requireLogin, getAiConsent);
usersRouter.put("/me/ai-consent", requireLogin, putAiConsent);
usersRouter.get("/me/bundle-discount", requireLogin, getMyBundleDiscount);
usersRouter.put("/me/bundle-discount", requireLogin, putMyBundleDiscount);

export const banksRouter = Router();
banksRouter.get("/", getBanks);
