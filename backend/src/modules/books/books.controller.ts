import type { RequestHandler } from "express";
import { z } from "zod";
import { validate } from "../../validate.ts";
import { findCategories } from "./books.repository.ts";
import { lookUpBook, registerBook } from "./books.service.ts";

const isbn = z.string("ISBN을 입력해 주세요.").regex(/^\d{13}$/, "ISBN은 13자리 숫자로 입력해 주세요.");

const text = (label: string, max: number) =>
  z
    .string(`${label} 입력해 주세요.`)
    .trim()
    .min(1, `${label} 입력해 주세요.`)
    .max(max, `${label} ${max.toLocaleString("ko-KR")}자까지 입력할 수 있습니다.`);

const integer = (label: string, min: number, max: number) =>
  z
    .int(`${label} 숫자로 입력해 주세요.`)
    .min(min, `${label} ${min} 이상으로 입력해 주세요.`)
    .max(max, `${label} ${max.toLocaleString("ko-KR")} 이하로 입력해 주세요.`);

const newBookSchema = z.object(
  {
    isbn,
    title: text("제목을", 200),
    author: text("저자를", 100),
    publisher: text("출판사를", 100),
    publishedDate: z.iso.date("출간일을 입력해 주세요."),
    categoryId: z.int("카테고리를 선택해 주세요.").positive("카테고리를 선택해 주세요."),
    coverUrl: text("표지 이미지 주소를", 500).regex(
      /^(https?:\/\/|\/(?!\/))\S+$/,
      "표지 이미지 주소는 http://, https://, / 중 하나로 시작해야 합니다.",
    ),
    listPrice: integer("정가를", 1, 10_000_000),
    price: integer("판매가를", 1, 10_000_000),
    description: text("책 소개를", 10_000),
    // 목차만 필수가 아니다.
    toc: z
      .string("목차를 확인해 주세요.")
      .trim()
      .max(10_000, "목차를 10,000자까지 입력할 수 있습니다.")
      .nullish()
      .transform((value) => value || null),
    stock: integer("재고 수량을", 0, 1_000_000),
  },
  "도서 정보를 입력해 주세요.",
);

export const getCategories: RequestHandler = async (_req, res) => {
  res.json({ categories: await findCategories() });
};

export const getBookInfo: RequestHandler = async (req, res) => {
  res.json(await lookUpBook(validate(isbn, req.params.isbn)));
};

export const postBook: RequestHandler = async (req, res) => {
  res.status(201).json(await registerBook(validate(newBookSchema, req.body)));
};
