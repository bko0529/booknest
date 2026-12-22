import type { RequestHandler } from "express";
import { z } from "zod";
import { validate } from "../../validate.ts";
import { accountFields } from "./account.schema.ts";
import { changePassword, changePhone, getProfile } from "./account.service.ts";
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

export const getMe: RequestHandler = async (_req, res) => {
  res.json(await getProfile(res.locals.user.id));
};

const passwordSchema = z.object(
  {
    currentPassword: z
      .string("현재 비밀번호를 입력해 주세요.")
      .min(1, "현재 비밀번호를 입력해 주세요.")
      .max(100, "현재 비밀번호를 확인해 주세요."),
    newPassword: accountFields.password,
  },
  "비밀번호를 입력해 주세요.",
);

export const patchPassword: RequestHandler = async (req, res) => {
  const { currentPassword, newPassword } = validate(passwordSchema, req.body);
  await changePassword(res.locals.user.id, currentPassword, newPassword);
  res.status(204).end();
};

// 새 전화번호는 따로 받지 않고 본인인증 결과의 번호를 쓴다.
const phoneSchema = z.object(
  { verificationToken: z.string("본인인증을 완료해 주세요.").min(1, "본인인증을 완료해 주세요.") },
  "본인인증을 완료해 주세요.",
);

export const patchPhone: RequestHandler = async (req, res) => {
  const { verificationToken } = validate(phoneSchema, req.body);
  res.json({ phone: await changePhone(res.locals.user.id, verificationToken) });
};
