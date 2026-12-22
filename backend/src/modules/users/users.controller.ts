import type { RequestHandler } from "express";
import { z } from "zod";
import { validate } from "../../validate.ts";
import { accountFields } from "./account.schema.ts";
import { personFields } from "./person.schema.ts";
import { signUp } from "./users.service.ts";

const signupSchema = z.object(
  {
    ...accountFields,
    ...personFields,
    verificationToken: z.string("본인인증을 완료해 주세요.").min(1, "본인인증을 완료해 주세요."),
    agreements: z.array(
      z.object({ type: z.string(), version: z.string() }, "약관 동의를 확인해 주세요."),
      "약관 동의를 확인해 주세요.",
    ),
  },
  "가입 정보를 입력해 주세요.",
);

export const postUser: RequestHandler = async (req, res) => {
  res.status(201).json(await signUp(validate(signupSchema, req.body)));
};

export const getMe: RequestHandler = (_req, res) => {
  const { id, nickname, role } = res.locals.user;
  res.json({ id, nickname, role });
};
