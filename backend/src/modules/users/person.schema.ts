import { z } from "zod";

// 본인인증과 회원가입이 같은 규칙으로 검사해야 두 값을 비교할 수 있다.
export const personFields = {
  name: z
    .string("이름을 입력해 주세요.")
    .trim()
    .normalize()
    .min(1, "이름을 입력해 주세요.")
    .max(50, "이름은 50자까지 입력할 수 있습니다."),
  birthDate: z.iso.date("생년월일을 확인해 주세요."),
  // 010-1234-5678과 01012345678을 같은 번호로 다룬다.
  phone: z
    .string("전화번호를 입력해 주세요.")
    .transform((value) => value.replace(/[\s-]/g, ""))
    .pipe(z.string().regex(/^01[016789]\d{7,8}$/, "전화번호를 확인해 주세요.")),
};
