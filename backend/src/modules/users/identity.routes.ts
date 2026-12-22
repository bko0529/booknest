import { Router } from "express";
import { postVerification } from "./identity.controller.ts";

export const identityRouter = Router();

identityRouter.post("/", postVerification);
