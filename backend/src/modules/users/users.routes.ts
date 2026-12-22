import { Router } from "express";
import { requireLogin } from "../../middlewares/auth.ts";
import { getMe, postUser } from "./users.controller.ts";

export const usersRouter = Router();

usersRouter.post("/", postUser);
usersRouter.get("/me", requireLogin, getMe);
