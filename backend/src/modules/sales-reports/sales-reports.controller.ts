import type { RequestHandler } from "express";
import { z } from "zod";
import { validate } from "../../validate.ts";
import { getSalesReport } from "./sales-reports.service.ts";

const date = z.iso
  .date("날짜를 확인해 주세요.")
  .refine((value) => value >= "2000-01-01" && value <= "2099-12-31", "날짜를 확인해 주세요.");
const periodSchema = z
  .object({ from: date, to: date })
  .refine(({ from, to }) => from <= to, "시작일은 종료일보다 늦을 수 없습니다.");

export const getAdminSalesReport: RequestHandler = async (req, res) => {
  const { from, to } = validate(periodSchema, req.query);
  res.json(await getSalesReport(from, to));
};
