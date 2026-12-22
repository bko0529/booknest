import { Router } from "express";
import { getBookInfo, getCategories, postBook } from "./books.controller.ts";

export const categoriesRouter = Router();
categoriesRouter.get("/", getCategories);

// app.ts에서 관리자 확인을 거친 뒤 /api/admin 아래에 연결한다.
export const adminBooksRouter = Router();
adminBooksRouter.get("/book-infos/:isbn", getBookInfo);
adminBooksRouter.post("/books", postBook);
