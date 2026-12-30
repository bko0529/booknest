import type { RequestHandler } from "express";
import { z } from "zod";
import { validate } from "../../validate.ts";
import { bookId, isbn } from "../books/books.schema.ts";
import { READING_STATUSES } from "./bookshelf.repository.ts";
import {
  addToShelf,
  changeReading,
  getConfirmedBooks,
  getShelf,
  getShelfItem,
  removeFromShelf,
} from "./bookshelf.service.ts";

const page = z.coerce.number().int().min(1).max(100_000).catch(1);
const pageSchema = z.object({ page });
const listSchema = z.object({ page, status: z.enum(READING_STATUSES).catch("READING") });
const status = z.enum(READING_STATUSES, "읽는 중과 다 읽음 중에서 골라 주세요.");
const addSchema = z.object({ isbn, status }, "담을 도서를 골라 주세요.");
const dateError = "날짜를 확인해 주세요.";
const date = z.iso.date(dateError).nullable();
const readingSchema = z.object({ status, startedOn: date, finishedOn: date }, "읽은 상태를 확인해 주세요.");

export const getBookshelf: RequestHandler = async (req, res) => {
  const query = validate(listSchema, req.query);
  res.json(await getShelf(res.locals.user.id, query.status, query.page));
};

export const postShelfItem: RequestHandler = async (req, res) => {
  const input = validate(addSchema, req.body);
  res.status(201).json(await addToShelf(res.locals.user.id, input.isbn, input.status));
};

export const getShelfItemById: RequestHandler = async (req, res) => {
  res.json(await getShelfItem(res.locals.user.id, validate(bookId, req.params.bookId)));
};

export const putShelfItem: RequestHandler = async (req, res) => {
  await changeReading(res.locals.user.id, validate(bookId, req.params.bookId), validate(readingSchema, req.body));
  res.status(204).end();
};

export const deleteShelfItemById: RequestHandler = async (req, res) => {
  await removeFromShelf(res.locals.user.id, validate(bookId, req.params.bookId));
  res.status(204).end();
};

export const getMyConfirmedBooks: RequestHandler = async (req, res) => {
  res.json(await getConfirmedBooks(res.locals.user.id, validate(pageSchema, req.query).page));
};
