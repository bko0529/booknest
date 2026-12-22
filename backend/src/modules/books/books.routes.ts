import { Router } from "express";
import {
  deleteAdminBooks,
  getAdminBook,
  getAdminBooks,
  patchAdminBook,
  patchSaleStatus,
  postRestock,
} from "./admin-books.controller.ts";
import { getBookById } from "./book-detail.controller.ts";
import { getBookInfo, getCategories, postBook } from "./books.controller.ts";
import { getFeatured } from "./featured-books.controller.ts";
import { getBooks } from "./search-books.controller.ts";

export const categoriesRouter = Router();
categoriesRouter.get("/", getCategories);

export const booksRouter = Router();
booksRouter.get("/", getBooks);
booksRouter.get("/featured", getFeatured);
// "featured"가 도서 번호로 읽히지 않게 마지막에 둔다.
booksRouter.get("/:id", getBookById);

// app.ts에서 관리자 확인을 거친 뒤 /api/admin 아래에 연결한다.
export const adminBooksRouter = Router();
adminBooksRouter.get("/book-infos/:isbn", getBookInfo);
adminBooksRouter.post("/books", postBook);
adminBooksRouter.get("/books", getAdminBooks);
adminBooksRouter.delete("/books", deleteAdminBooks);
// "status"가 도서 번호로 읽히지 않게 /books/:id보다 먼저 둔다.
adminBooksRouter.patch("/books/status", patchSaleStatus);
adminBooksRouter.get("/books/:id", getAdminBook);
adminBooksRouter.patch("/books/:id", patchAdminBook);
adminBooksRouter.post("/books/:id/restocks", postRestock);
