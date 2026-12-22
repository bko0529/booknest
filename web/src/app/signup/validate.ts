export type Values = {
  email: string;
  password: string;
  nickname: string;
  name: string;
  birthDate: string;
  phone: string;
};
export type FieldName = keyof Values;
// identity와 agreements는 입력칸이 아니라 묶음 아래에 보여줄 오류이다.
export type Errors = Partial<Record<FieldName | "identity" | "agreements" | "form", string>>;

// 서버도 같은 규칙으로 다시 검사한다. 여기서는 입력한 사람에게 빨리 알려주기만 한다.
export function validatePerson(values: Values): Errors {
  const errors: Errors = {};
  if (!values.name.trim()) errors.name = "이름을 입력해 주세요.";
  if (!values.birthDate) errors.birthDate = "생년월일을 입력해 주세요.";
  if (!/^01[016789]\d{7,8}$/.test(values.phone.replace(/[\s-]/g, ""))) {
    errors.phone = "전화번호를 확인해 주세요. 예: 010-1234-5678";
  }
  return errors;
}

export function validateAccount(values: Values): Errors {
  const errors: Errors = {};
  if (!/^\S+@\S+\.\S+$/.test(values.email.trim())) errors.email = "이메일 형식을 확인해 주세요.";
  if (!/^(?=.*[A-Za-z])(?=.*\d)(?=.*[^A-Za-z0-9])[\x21-\x7e]{8,16}$/.test(values.password)) {
    errors.password = "비밀번호는 영문, 숫자, 특수문자를 모두 포함해 8~16자로 입력해 주세요.";
  }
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
