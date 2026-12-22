import { z } from "zod";

// 환경 변수를 서버가 켜질 때 한 번 검사한다. 빠진 값이 있으면 바로 멈춘다.
const schema = z.object({
  NODE_ENV: z.string().default("development"),
  PORT: z.coerce.number().int().default(4000),
  DB_HOST: z.string().default("127.0.0.1"),
  DB_PORT: z.coerce.number().int().default(3306),
  DB_USER: z.string().min(1),
  DB_PASSWORD: z.string().default(""),
  DB_NAME: z.string().default("booknest"),
  UPLOAD_DIR: z.string().default("uploads"), // 회원이 올린 사진을 두는 폴더
});

export const config = schema.parse(process.env);
