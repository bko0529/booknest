import { Router } from "express";
import { postFindEmail, postLogin, postLogout, postResetPassword } from "./auth.controller.ts";

export const authRouter = Router();

authRouter.post("/login", postLogin);
authRouter.post("/logout", postLogout);
authRouter.post("/find-email", postFindEmail);
authRouter.post("/reset-password", postResetPassword);
