import bcrypt from "bcrypt";
import { pool, withTransaction } from "../../db.ts";
import { AppError } from "../../middlewares/error.ts";
import { createToken, hashToken } from "../../token.ts";
import {
  type Client,
  deleteSession,
  deleteUserSessions,
  extendSession,
  findAccountByEmail,
  findAccountByPerson,
  findSessionUser,
  getLoginFailCount,
  insertSession,
  type LoginUser,
  reactivateUser,
  refreshLastActive,
  reserveLoginAttempt,
  resetLoginFailCount,
  updateLastActive,
  updatePassword,
} from "./auth.repository.ts";
import { checkVerifiedPerson, consumeVerification, getVerifiedPerson } from "./identity.service.ts";
import { BCRYPT_ROUNDS } from "./users.service.ts";

export const MAX_FAILS = 5;
// 요청이 없을 때 로그인을 유지하는 시간(분)
const SESSION_MINUTES: Record<Client, number> = { WEB: 30, APP: 30 * 24 * 60 };

// 없는 아이디도 비밀번호 비교만큼 시간이 걸리게 해서, 응답 속도로 가입 여부를 알 수 없게 한다.
const dummyHash = bcrypt.hash(createToken(), BCRYPT_ROUNDS);

const loginFailed = () => new AppError(401, "LOGIN_FAILED", "아이디 또는 비밀번호가 일치하지 않습니다.");
const loginLocked = () =>
  new AppError(403, "LOGIN_LOCKED", "비밀번호를 5회 연속 잘못 입력했습니다. 본인인증을 하면 다시 로그인할 수 있습니다.");

export type LoginInput = { email: string; password: string; client: Client; verificationToken?: string };

export async function login(input: LoginInput): Promise<{ token: string; user: LoginUser }> {
  const account = await findAccountByEmail(input.email);
  if (!account) {
    await bcrypt.compare(input.password, await dummyHash);
    throw loginFailed();
  }

  if (!(await reserveLoginAttempt(account.id, MAX_FAILS))) {
    if (!input.verificationToken) throw loginLocked();
    const token = input.verificationToken;
    await checkVerifiedPerson(token, "UNLOCK_LOGIN", account);
    await withTransaction(async (conn) => {
      await consumeVerification(conn, token, "UNLOCK_LOGIN");
      await resetLoginFailCount(conn, account.id);
    });
    if (!(await reserveLoginAttempt(account.id, MAX_FAILS))) throw loginLocked();
  }

  if (!(await bcrypt.compare(input.password, account.passwordHash))) {
    throw (await getLoginFailCount(account.id)) >= MAX_FAILS ? loginLocked() : loginFailed();
  }
  await resetLoginFailCount(pool, account.id);

  if (account.role === "ADMIN" && input.client === "APP") {
    throw new AppError(403, "ADMIN_WEB_ONLY", "관리자는 웹에서만 로그인할 수 있습니다.");
  }

  const dormantToken = account.status === "DORMANT" ? input.verificationToken : undefined;
  if (account.status === "DORMANT") {
    if (!dormantToken) {
      throw new AppError(403, "ACCOUNT_DORMANT", "휴면 회원입니다. 본인인증을 하면 휴면 상태가 해제됩니다.");
    }
    await checkVerifiedPerson(dormantToken, "REACTIVATE", account);
  }

  const token = createToken();
  await withTransaction(async (conn) => {
    if (dormantToken) {
      await consumeVerification(conn, dormantToken, "REACTIVATE");
      await reactivateUser(conn, account.id);
    }
    if (!(await updateLastActive(conn, account.id, account.passwordHash))) throw loginFailed();
    await insertSession(conn, account.id, hashToken(token), input.client, SESSION_MINUTES[input.client]);
  });
  return { token, user: { id: account.id, nickname: account.nickname, role: account.role } };
}

// 토큰이 맞으면 회원을 돌려주고 만료 시각을 늘린다.
export async function authenticate(token: string, client: Client): Promise<LoginUser | null> {
  const tokenHash = hashToken(token);
  const found = await findSessionUser(tokenHash, client);
  if (!found) return null;
  await extendSession(tokenHash, SESSION_MINUTES[client]);
  if (found.activeLongAgo) await refreshLastActive(found.user.id);
  return found.user;
}

export const logout = (token: string) => deleteSession(hashToken(token));

const accountNotFound = () =>
  new AppError(404, "ACCOUNT_NOT_FOUND", "본인인증 정보로 가입한 계정이 없습니다.");

export async function findEmail(verificationToken: string): Promise<string> {
  const account = await findAccountByPerson(await getVerifiedPerson(verificationToken, "FIND_EMAIL"));
  if (!account) throw accountNotFound();
  await withTransaction((conn) => consumeVerification(conn, verificationToken, "FIND_EMAIL"));
  return maskEmail(account.email);
}

export async function resetPassword(verificationToken: string, password: string): Promise<void> {
  const account = await findAccountByPerson(await getVerifiedPerson(verificationToken, "RESET_PASSWORD"));
  if (!account) throw accountNotFound();
  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  await withTransaction(async (conn) => {
    await consumeVerification(conn, verificationToken, "RESET_PASSWORD");
    if (!(await updatePassword(conn, account.id, passwordHash))) throw accountNotFound();
    await deleteUserSessions(conn, account.id);
  });
}

// reader@example.com → re***@example.com. 별 개수를 고정해 글자 수도 알 수 없게 한다.
export function maskEmail(email: string): string {
  const at = email.lastIndexOf("@");
  const shown = at > 3 ? 2 : at > 1 ? 1 : 0;
  return `${email.slice(0, shown)}***${email.slice(at)}`;
}
