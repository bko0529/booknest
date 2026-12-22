import type { RequestHandler } from "express";
import { z } from "zod";
import { validate } from "../../validate.ts";
import { createVerification } from "./identity.service.ts";
import { personFields } from "./person.schema.ts";

const bodySchema = z.object(
  {
    purpose: z.enum(
      ["SIGNUP", "FIND_EMAIL", "RESET_PASSWORD", "CHANGE_PHONE", "UNLOCK_LOGIN", "REACTIVATE"],
      "본인인증 용도를 확인해 주세요.",
    ),
    ...personFields,
  },
  "본인인증 정보를 입력해 주세요.",
);

export const postVerification: RequestHandler = async (req, res) => {
  const { purpose, ...person } = validate(bodySchema, req.body);
  res.status(201).json({ verificationToken: await createVerification(purpose, person) });
};
