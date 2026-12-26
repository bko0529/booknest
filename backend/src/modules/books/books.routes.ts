import { Router } from "express";
import { requireLogin } from "../../middlewares/auth.ts";
import {
  deleteAdminBooks,
  getAdminBook,
  getAdminBooks,
  patchAdminBook,
  patchSaleStatus,
  postRestock,
} from "./admin-books.controller.ts";
import { getBookById } from "./book-detail.controller.ts";
import { getBookLookups } from "./book-lookup.controller.ts";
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

// 팔 도서를 찾는다 (FR-MK-01, FR-ES-03). 지금 파는 상품이 없는 도서도 나온다.
export const bookLookupsRouter = Router();
bookLookupsRouter.get("/", requireLogin, getBookLookups);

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
