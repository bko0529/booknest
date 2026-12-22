import type { RequestHandler } from "express";
import { z } from "zod";
import { validate } from "../../validate.ts";
import { personFields } from "./person.schema.ts";
import { signUp } from "./users.service.ts";

const PASSWORD_MESSAGE = "비밀번호는 영문, 숫자, 특수문자를 모두 포함해 8~16자로 입력해 주세요.";

const signupSchema = z.object(
  {
    email: z
      .string("이메일을 입력해 주세요.")
      .trim()
      .toLowerCase()
      .max(100, "이메일은 100자까지 입력할 수 있습니다.")
      .pipe(z.email("이메일 형식을 확인해 주세요.")),
    password: z
      .string(PASSWORD_MESSAGE)
      .regex(/^(?=.*[A-Za-z])(?=.*\d)(?=.*[^A-Za-z0-9])[\x21-\x7e]{8,16}$/, PASSWORD_MESSAGE),
    nickname: z
      .string("닉네임을 입력해 주세요.")
      .trim()
      .normalize()
      .min(1, "닉네임을 입력해 주세요.")
      .max(30, "닉네임은 30자까지 입력할 수 있습니다."),
    ...personFields,
    verificationToken: z.string("본인인증을 완료해 주세요.").min(1, "본인인증을 완료해 주세요."),
    agreements: z.array(
      z.object({ type: z.string(), version: z.string() }, "약관 동의를 확인해 주세요."),
      "약관 동의를 확인해 주세요.",
    ),
  },
  "가입 정보를 입력해 주세요.",
);

export const postUser: RequestHandler = async (req, res) => {
  res.status(201).json(await signUp(validate(signupSchema, req.body)));
};
