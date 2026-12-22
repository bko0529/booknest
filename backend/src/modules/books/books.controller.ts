import type { RequestHandler } from "express";
import { z } from "zod";
import { validate } from "../../validate.ts";
import { findCategories } from "./books.repository.ts";
import { editableFields, integer, isbn, MAX_STOCK, text } from "./books.schema.ts";
import { lookUpBook, registerBook } from "./books.service.ts";

const newBookSchema = z.object(
  {
    isbn,
    title: text("제목을", 200),
    author: text("저자를", 100),
    publisher: text("출판사를", 100),
    publishedDate: z.iso.date("출간일을 입력해 주세요."),
    categoryId: z.int("카테고리를 선택해 주세요.").positive("카테고리를 선택해 주세요."),
    listPrice: integer("정가를", 1, 10_000_000),
    ...editableFields,
    stock: integer("재고 수량을", 0, MAX_STOCK),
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
