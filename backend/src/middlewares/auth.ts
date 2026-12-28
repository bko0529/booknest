import type { CookieOptions, Request, RequestHandler } from "express";
import { config } from "../config.ts";
import type { Client, LoginUser } from "../modules/users/auth.repository.ts";
import { authenticate } from "../modules/users/auth.service.ts";
import { AppError } from "./error.ts";

declare global {
  namespace Express {
    interface Locals {
      // requireLogin을 지난 요청에만 들어 있다.
      user: LoginUser;
      // optionalLogin을 지난 요청에서, 로그인했을 때만 들어 있다.
      viewer?: LoginUser;
    }
  }
}

export const SESSION_COOKIE = "session";
// 자바스크립트가 읽을 수 없고, 다른 사이트가 보낸 요청에는 붙지 않는 쿠키
export const sessionCookieOptions: CookieOptions = {
  httpOnly: true,
  sameSite: "lax",
  secure: config.NODE_ENV === "production",
  path: "/",
};

// 앱은 Authorization 헤더로, 웹은 쿠키로 토큰을 보낸다.
export function readToken(req: Request): { token: string; client: Client } | null {
  const bearer = req.headers.authorization?.match(/^Bearer (\S+)$/i)?.[1];
  if (bearer) return { token: bearer, client: "APP" };
  const cookie = req.headers.cookie
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${SESSION_COOKIE}=`));
  const token = cookie?.slice(SESSION_COOKIE.length + 1);
  return token ? { token, client: "WEB" } : null;
}

async function findLoginUser(req: Request): Promise<LoginUser | null> {
  const found = readToken(req);
  return found && (await authenticate(found.token, found.client));
}

export const requireLogin: RequestHandler = async (req, res, next) => {
  const user = await findLoginUser(req);
  if (!user) throw new AppError(401, "LOGIN_REQUIRED", "로그인이 필요합니다.");
  res.locals.user = user;
  next();
};

// 비회원도 볼 수 있지만, 로그인한 회원에게는 내 것인지도 알려주는 주소에 쓴다.
export const optionalLogin: RequestHandler = async (req, res, next) => {
  res.locals.viewer = (await findLoginUser(req)) ?? undefined;
  next();
};

// requireLogin 다음에 둔다.
export const requireAdmin: RequestHandler = (_req, res, next) => {
  if (res.locals.user.role !== "ADMIN") throw new AppError(403, "ADMIN_ONLY", "관리자만 이용할 수 있습니다.");
  next();
};
