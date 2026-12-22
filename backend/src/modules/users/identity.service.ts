import type { PoolConnection } from "mysql2/promise";
import { type Person, verifyIdentity } from "../../external/identity.ts";
import { AppError } from "../../middlewares/error.ts";
import { createToken, hashToken } from "../../token.ts";
import {
  findUsableVerification,
  insertVerification,
  markVerificationUsed,
  type Purpose,
} from "./identity.repository.ts";

// 저장된 회원 정보에는 생년월일과 전화번호가 비어 있을 수 있다.
type PersonOnFile = { name: string; birthDate: string | null; phone: string | null };

const notVerified = () =>
  new AppError(400, "IDENTITY_NOT_VERIFIED", "본인인증이 만료되었거나 완료되지 않았습니다. 다시 인증해 주세요.");

// 본인인증을 하고 10분 동안 한 번만 쓸 수 있는 토큰을 만든다. DB에는 토큰의 해시만 남긴다.
export async function createVerification(purpose: Purpose, input: Person): Promise<string> {
  const result = await verifyIdentity(input);
  if (!result.success) {
    throw new AppError(400, "IDENTITY_FAILED", "본인인증에 실패했습니다. 입력한 정보를 확인해 주세요.");
  }
  const token = createToken();
  await insertVerification(hashToken(token), purpose, result.person);
  return token;
}

export async function getVerifiedPerson(token: string, purpose: Purpose): Promise<Person> {
  const person = await findUsableVerification(hashToken(token), purpose);
  if (!person) throw notVerified();
  return person;
}

// 인증한 사람과 비교할 사람의 정보가 같은지 확인한다.
export async function checkVerifiedPerson(token: string, purpose: Purpose, expected: PersonOnFile): Promise<void> {
  const person = await getVerifiedPerson(token, purpose);
  if (
    person.name !== expected.name ||
    person.birthDate !== expected.birthDate ||
    person.phone !== expected.phone
  ) {
    throw new AppError(400, "IDENTITY_MISMATCH", "입력한 정보가 본인인증 결과와 다릅니다.");
  }
}

export async function consumeVerification(conn: PoolConnection, token: string, purpose: Purpose): Promise<void> {
  if (!(await markVerificationUsed(conn, hashToken(token), purpose))) throw notVerified();
}
