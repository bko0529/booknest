import { Router } from "express";
import { postLogin, postLogout } from "./auth.controller.ts";

export const authRouter = Router();

authRouter.post("/login", postLogin);
authRouter.post("/logout", postLogout);
