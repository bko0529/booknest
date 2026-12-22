import { z } from "zod";

const PASSWORD_MESSAGE = "비밀번호는 영문, 숫자, 특수문자를 모두 포함해 8~16자로 입력해 주세요.";

export const emailField = z
  .string("이메일을 입력해 주세요.")
  .trim()
  .toLowerCase()
  .max(100, "이메일은 100자까지 입력할 수 있습니다.")
  .pipe(z.email("이메일 형식을 확인해 주세요."));

// 회원가입과 관리자 계정 만들기가 같은 규칙을 쓴다.
export const accountFields = {
  email: emailField,
  password: z
    .string(PASSWORD_MESSAGE)
    .regex(/^(?=.*[A-Za-z])(?=.*\d)(?=.*[^A-Za-z0-9])[\x21-\x7e]{8,16}$/, PASSWORD_MESSAGE),
  nickname: z
    .string("닉네임을 입력해 주세요.")
    .trim()
    .normalize()
    .min(1, "닉네임을 입력해 주세요.")
    .max(30, "닉네임은 30자까지 입력할 수 있습니다."),
};
