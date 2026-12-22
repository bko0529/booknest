import { createHash, randomBytes } from "node:crypto";
import type { PoolConnection } from "mysql2/promise";
import { type Person, verifyIdentity } from "../../external/identity.ts";
import { AppError } from "../../middlewares/error.ts";
import {
  findUsableVerification,
  insertVerification,
  markVerificationUsed,
  type Purpose,
} from "./identity.repository.ts";

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

const notVerified = () =>
  new AppError(400, "IDENTITY_NOT_VERIFIED", "본인인증이 만료되었거나 완료되지 않았습니다. 다시 인증해 주세요.");

// 본인인증을 하고 10분 동안 한 번만 쓸 수 있는 토큰을 만든다. DB에는 토큰의 해시만 남긴다.
export async function createVerification(purpose: Purpose, input: Person): Promise<string> {
  const result = await verifyIdentity(input);
  if (!result.success) {
    throw new AppError(400, "IDENTITY_FAILED", "본인인증에 실패했습니다. 입력한 정보를 확인해 주세요.");
  }
  const token = randomBytes(32).toString("base64url");
  await insertVerification(hashToken(token), purpose, result.person);
  return token;
}

export async function getVerifiedPerson(token: string, purpose: Purpose): Promise<Person> {
  const person = await findUsableVerification(hashToken(token), purpose);
  if (!person) throw notVerified();
  return person;
}

export async function consumeVerification(conn: PoolConnection, token: string, purpose: Purpose): Promise<void> {
  if (!(await markVerificationUsed(conn, hashToken(token), purpose))) throw notVerified();
}
