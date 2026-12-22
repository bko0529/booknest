import { z } from "zod";
import { text } from "../books/books.schema.ts";

export const recipient = text("수령인 이름을", 50);
// 휴대전화가 아닌 번호로도 받을 수 있다. 예: 02-123-4567
export const recipientPhone = z
  .string("연락처를 입력해 주세요.")
  .transform((value) => value.replace(/[\s-]/g, ""))
  .pipe(z.string().regex(/^0\d{8,10}$/, "연락처를 확인해 주세요."));
