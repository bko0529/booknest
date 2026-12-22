import type { z } from "zod";
import { AppError } from "./middlewares/error.ts";

// 요청 값을 검사한다. 맞지 않으면 첫 번째 문제를 400으로 알려준다.
export function validate<T extends z.ZodType>(schema: T, value: unknown): z.output<T> {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  throw new AppError(400, "INVALID_INPUT", result.error.issues[0]?.message ?? "입력 값을 확인해 주세요.");
}
