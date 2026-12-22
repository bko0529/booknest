import { Router } from "express";
import { postUser } from "./users.controller.ts";

export const usersRouter = Router();

usersRouter.post("/", postUser);
