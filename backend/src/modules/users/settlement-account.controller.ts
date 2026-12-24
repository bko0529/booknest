import type { RequestHandler } from "express";
import { z } from "zod";
import { validate } from "../../validate.ts";
import { banks } from "./banks.data.ts";
import { personFields } from "./person.schema.ts";
import { getSettlementAccount, saveSettlementAccount } from "./settlement-account.service.ts";

const accountSchema = z.object(
  {
    bankName: z.enum(banks, "은행을 선택해 주세요."),
    // 123-456-789012와 123456789012를 같은 계좌로 다룬다.
    accountNumber: z
      .string("계좌번호를 입력해 주세요.")
      .transform((value) => value.replace(/[\s-]/g, ""))
      .pipe(z.string().regex(/^\d{10,16}$/, "계좌번호는 숫자 10~16자리로 입력해 주세요.")),
    // 회원 이름과 비교하므로 이름과 같은 규칙으로 다듬는다.
    accountHolder: z
      .string("예금주를 입력해 주세요.")
      .trim()
      .min(1, "예금주를 입력해 주세요.")
      .max(50, "예금주는 50자까지 입력할 수 있습니다.")
      .pipe(personFields.name),
  },
  "정산 계좌 정보를 입력해 주세요.",
);

export const getBanks: RequestHandler = (_req, res) => {
  res.json({ banks });
};

export const getAccount: RequestHandler = async (_req, res) => {
  res.json({ account: await getSettlementAccount(res.locals.user.id) });
};

export const putAccount: RequestHandler = async (req, res) => {
  res.json({ account: await saveSettlementAccount(res.locals.user.id, validate(accountSchema, req.body)) });
};
