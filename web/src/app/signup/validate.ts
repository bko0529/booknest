import { validatePassword } from "@/lib/validate-password";
import type { Person } from "@/lib/validate-person";

export type Values = Person & { email: string; password: string; nickname: string };
export type FieldName = keyof Values;
// identity와 agreements는 입력칸이 아니라 묶음 아래에 보여줄 오류이다.
export type Errors = Partial<Record<FieldName | "identity" | "agreements" | "form", string>>;

// 서버도 같은 규칙으로 다시 검사한다. 여기서는 입력한 사람에게 빨리 알려주기만 한다.
export function validateAccount(values: Values): Errors {
  const errors: Errors = {};
  if (!/^\S+@\S+\.\S+$/.test(values.email.trim())) errors.email = "이메일 형식을 확인해 주세요.";
  const passwordError = validatePassword(values.password);
  if (passwordError) errors.password = passwordError;
  if (!values.nickname.trim()) errors.nickname = "닉네임을 입력해 주세요.";
  return errors;
}

// 서버가 돌려준 오류를 어느 칸 아래에 보여줄지 정한다.
export function errorsFromServer(error: { code: string; message: string }): Errors {
  switch (error.code) {
    case "NICKNAME_TAKEN":
      return { nickname: error.message };
    case "UNDER_AGE":
      return { birthDate: error.message };
    case "AGREEMENT_REQUIRED":
      return { agreements: error.message };
    case "IDENTITY_FAILED":
    case "IDENTITY_MISMATCH":
    case "IDENTITY_NOT_VERIFIED":
      return { identity: error.message };
    default:
      return { form: error.message };
  }
}
