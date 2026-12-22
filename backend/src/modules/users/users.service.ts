import bcrypt from "bcrypt";
import { withTransaction } from "../../db.ts";
import type { Person } from "../../external/identity.ts";
import { AppError } from "../../middlewares/error.ts";
import { ageOn, todayInKorea } from "./age.ts";
import { consumeVerification, getVerifiedPerson } from "./identity.service.ts";
import { terms } from "./terms.data.ts";
import { duplicatedUserColumn, insertAgreement, insertSignupPoint, insertUser } from "./users.repository.ts";

const SIGNUP_POINT = 1000;
const MIN_AGE = 14;
const BCRYPT_ROUNDS = 12;

export type SignupInput = Person & {
  email: string;
  password: string;
  nickname: string;
  verificationToken: string;
  agreements: { type: string; version: string }[];
};

export async function signUp(input: SignupInput) {
  for (const term of terms) {
    const agreed = input.agreements.some((a) => a.type === term.type && a.version === term.version);
    if (!agreed) throw new AppError(400, "AGREEMENT_REQUIRED", `${term.title} 동의가 필요합니다.`);
  }

  const verified = await getVerifiedPerson(input.verificationToken, "SIGNUP");
  if (
    verified.name !== input.name ||
    verified.birthDate !== input.birthDate ||
    verified.phone !== input.phone
  ) {
    throw new AppError(400, "IDENTITY_MISMATCH", "입력한 정보가 본인인증 결과와 다릅니다.");
  }
  if (ageOn(verified.birthDate, todayInKorea()) < MIN_AGE) {
    throw new AppError(400, "UNDER_AGE", "만 14세 미만은 가입할 수 없습니다.");
  }

  // 해시는 일부러 느리게 만들어지므로 트랜잭션을 열기 전에 끝낸다.
  const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);

  try {
    return await withTransaction(async (conn) => {
      await consumeVerification(conn, input.verificationToken, "SIGNUP");
      const id = await insertUser(conn, {
        email: input.email,
        passwordHash,
        name: input.name,
        nickname: input.nickname,
        phone: input.phone,
        birthDate: input.birthDate,
        pointBalance: SIGNUP_POINT,
      });
      for (const term of terms) await insertAgreement(conn, id, term.type, term.version);
      await insertSignupPoint(conn, id, SIGNUP_POINT);
      return { id, email: input.email, nickname: input.nickname, pointBalance: SIGNUP_POINT };
    });
  } catch (error) {
    // 동시에 가입해도 DB의 UNIQUE 제약이 하나만 통과시킨다.
    const column = duplicatedUserColumn(error);
    if (column === "nickname") {
      throw new AppError(409, "NICKNAME_TAKEN", "이미 사용 중인 닉네임입니다. 다른 닉네임을 입력해 주세요.");
    }
    if (column) throw new AppError(409, "ALREADY_REGISTERED", "이미 가입된 회원입니다.");
    throw error;
  }
}
