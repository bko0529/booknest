import bcrypt from "bcrypt";
import type { PoolConnection } from "mysql2/promise";
import { withTransaction } from "../../db.ts";
import { AppError } from "../../middlewares/error.ts";
import { getLoginFailCount, reserveLoginAttempt } from "./auth.repository.ts";
import { MAX_FAILS } from "./auth.service.ts";
import { consumeVerification, getVerifiedPerson } from "./identity.service.ts";
import {
  duplicatedUserColumn,
  findPasswordHash,
  findProfile,
  isActiveUser,
  lockUser,
  type Profile,
  replacePassword,
  updatePhone,
} from "./users.repository.ts";
import { BCRYPT_ROUNDS } from "./users.service.ts";

// 로그인을 확인한 직후에 탈퇴한 경우이다.
export const loginRequired = () => new AppError(401, "LOGIN_REQUIRED", "로그인이 필요합니다.");
const passwordLocked = () =>
  new AppError(403, "PASSWORD_LOCKED", "비밀번호를 5회 연속 잘못 입력했습니다. 비밀번호 재설정을 이용해 주세요.");

// 회원을 잠그고, 그사이 탈퇴했으면 멈춘다. 탈퇴한 회원에게 새 주문이나 배송지가 생기지 않게 한다.
export async function lockActiveUser(conn: PoolConnection, userId: number): Promise<void> {
  await lockUser(conn, userId);
  if (!(await isActiveUser(conn, userId))) throw loginRequired();
}

export async function getProfile(userId: number): Promise<Profile> {
  const profile = await findProfile(userId);
  if (!profile) throw loginRequired();
  return profile;
}

// 현재 비밀번호를 계속 추측하지 못하게 로그인과 같은 실패 횟수를 쓴다.
export async function changePassword(userId: number, currentPassword: string, newPassword: string): Promise<void> {
  const currentHash = await findPasswordHash(userId);
  if (!currentHash) throw loginRequired();
  if (!(await reserveLoginAttempt(userId, MAX_FAILS))) throw passwordLocked();
  if (!(await bcrypt.compare(currentPassword, currentHash))) {
    throw (await getLoginFailCount(userId)) >= MAX_FAILS
      ? passwordLocked()
      : new AppError(400, "PASSWORD_MISMATCH", "현재 비밀번호가 일치하지 않습니다.");
  }
  if (!(await replacePassword(userId, currentHash, await bcrypt.hash(newPassword, BCRYPT_ROUNDS)))) {
    throw new AppError(409, "PASSWORD_CHANGED", "그사이 비밀번호가 바뀌었습니다. 다시 시도해 주세요.");
  }
}

// 본인인증을 한 사람이 회원 본인이면 인증한 번호로 바꾼다.
export async function changePhone(userId: number, verificationToken: string): Promise<string> {
  const person = await getVerifiedPerson(verificationToken, "CHANGE_PHONE");
  const profile = await getProfile(userId);
  if (person.name !== profile.name || person.birthDate !== profile.birthDate) {
    throw new AppError(400, "IDENTITY_MISMATCH", "본인인증 결과가 회원 정보와 다릅니다.");
  }
  try {
    await withTransaction(async (conn) => {
      await consumeVerification(conn, verificationToken, "CHANGE_PHONE");
      if (!(await updatePhone(conn, userId, person.phone))) throw loginRequired();
    });
  } catch (error) {
    if (duplicatedUserColumn(error) !== "phone") throw error;
    throw new AppError(409, "PHONE_TAKEN", "이미 다른 회원이 사용 중인 전화번호입니다.");
  }
  return person.phone;
}
