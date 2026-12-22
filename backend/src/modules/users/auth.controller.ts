import type { RequestHandler } from "express";
import { z } from "zod";
import { readToken, SESSION_COOKIE, sessionCookieOptions } from "../../middlewares/auth.ts";
import { validate } from "../../validate.ts";
import { accountFields, emailField } from "./account.schema.ts";
import { findEmail, login, logout, resetPassword } from "./auth.service.ts";

const loginSchema = z.object(
  {
    email: emailField,
    password: z.string("비밀번호를 입력해 주세요.").min(1, "비밀번호를 입력해 주세요.").max(100, "비밀번호를 확인해 주세요."),
    client: z.enum(["WEB", "APP"], "접속 방법을 확인해 주세요.").default("WEB"),
    verificationToken: z.string("본인인증을 확인해 주세요.").optional(),
  },
  "로그인 정보를 입력해 주세요.",
);

export const postLogin: RequestHandler = async (req, res) => {
  const input = validate(loginSchema, req.body);
  const { token, user } = await login(input);
  if (input.client === "APP") {
    res.json({ user, token });
    return;
  }
  res.cookie(SESSION_COOKIE, token, sessionCookieOptions).json({ user });
};

// 이미 로그아웃됐거나 만료된 요청도 성공으로 답한다.
export const postLogout: RequestHandler = async (req, res) => {
  const found = readToken(req);
  if (found) await logout(found.token);
  res.clearCookie(SESSION_COOKIE, sessionCookieOptions).status(204).end();
};

const verificationToken = z.string("본인인증을 완료해 주세요.").min(1, "본인인증을 완료해 주세요.");
const findEmailSchema = z.object({ verificationToken }, "본인인증을 완료해 주세요.");
const resetPasswordSchema = z.object(
  { verificationToken, password: accountFields.password },
  "새 비밀번호를 입력해 주세요.",
);

export const postFindEmail: RequestHandler = async (req, res) => {
  const input = validate(findEmailSchema, req.body);
  res.json({ maskedEmail: await findEmail(input.verificationToken) });
};

export const postResetPassword: RequestHandler = async (req, res) => {
  const input = validate(resetPasswordSchema, req.body);
  await resetPassword(input.verificationToken, input.password);
  res.status(204).end();
};
