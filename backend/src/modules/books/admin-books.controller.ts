import type { RequestHandler } from "express";
import { z } from "zod";
import { validate } from "../../validate.ts";
import { changeSaleStatus, deleteBooks, editBook, getBook, listBooks, restock } from "./admin-books.service.ts";
import { editableFields, integer, MAX_STOCK } from "./books.schema.ts";

const listSchema = z.object({
  query: z.string("검색어를 확인해 주세요.").trim().max(100, "검색어는 100자까지 입력할 수 있습니다.").default(""),
  stock: z.enum(["SOLD_OUT", "LOW"]).optional().catch(undefined),
  page: z.coerce.number().int().min(1).max(100_000).catch(1),
});

const bookId = z.coerce.number("도서 번호를 확인해 주세요.").int().positive("도서 번호를 확인해 주세요.");

const bookIds = z
  .array(z.int("도서를 선택해 주세요.").positive("도서를 선택해 주세요."), "도서를 선택해 주세요.")
  .min(1, "도서를 선택해 주세요.")
  .max(100, "한 번에 100권까지 선택할 수 있습니다.");

const selectionSchema = z.object({ bookIds }, "도서를 선택해 주세요.");
const statusSchema = z.object(
  { bookIds, status: z.enum(["STOPPED", "ON_SALE"], "판매 상태를 확인해 주세요.") },
  "도서를 선택해 주세요.",
);
const restockSchema = z.object({ quantity: integer("입고 수량을", 1, MAX_STOCK) }, "입고 수량을 입력해 주세요.");
const editSchema = z.object(editableFields, "수정할 내용을 입력해 주세요.");

export const getAdminBooks: RequestHandler = async (req, res) => {
  const { query, stock, page } = validate(listSchema, req.query);
  res.json(await listBooks(query, stock, page));
};

export const getAdminBook: RequestHandler = async (req, res) => {
  res.json(await getBook(validate(bookId, req.params.id)));
};

export const patchSaleStatus: RequestHandler = async (req, res) => {
  const input = validate(statusSchema, req.body);
  res.json({ changed: await changeSaleStatus(input.bookIds, input.status) });
};

export const deleteAdminBooks: RequestHandler = async (req, res) => {
  res.json({ deleted: await deleteBooks(validate(selectionSchema, req.body).bookIds) });
};

export const patchAdminBook: RequestHandler = async (req, res) => {
  await editBook(validate(bookId, req.params.id), validate(editSchema, req.body));
  res.status(204).end();
};

export const postRestock: RequestHandler = async (req, res) => {
  const { quantity } = validate(restockSchema, req.body);
  res.json(await restock(validate(bookId, req.params.id), quantity));
};
