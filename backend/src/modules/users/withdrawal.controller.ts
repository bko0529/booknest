import type { RequestHandler } from "express";
import { SESSION_COOKIE, sessionCookieOptions } from "../../middlewares/auth.ts";
import { AppError } from "../../middlewares/error.ts";
import { getWithdrawalBlockers, withdraw } from "./withdrawal.service.ts";

// 관리자 계정은 서버의 명령으로만 만들므로 화면에서 없애지 못하게 한다.
export const requireMember: RequestHandler = (_req, res, next) => {
  if (res.locals.user.role === "ADMIN") throw new AppError(403, "MEMBER_ONLY", "관리자 계정은 탈퇴할 수 없습니다.");
  next();
};

export const getBlockers: RequestHandler = async (_req, res) => {
  res.json({ blockers: await getWithdrawalBlockers(res.locals.user.id) });
};

export const deleteMe: RequestHandler = async (_req, res) => {
  await withdraw(res.locals.user.id);
  res.clearCookie(SESSION_COOKIE, sessionCookieOptions).status(204).end();
};
