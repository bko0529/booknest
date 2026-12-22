import { Router } from "express";
import { requireLogin } from "../../middlewares/auth.ts";
import { getMe, patchPassword, patchPhone, postUser } from "./users.controller.ts";

export const usersRouter = Router();

usersRouter.post("/", postUser);
usersRouter.get("/me", requireLogin, getMe);
usersRouter.patch("/me/password", requireLogin, patchPassword);
usersRouter.patch("/me/phone", requireLogin, patchPhone);
