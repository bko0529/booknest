import { Router } from "express";
import { requireLogin } from "../../middlewares/auth.ts";
import {
  deleteShelfItemById,
  getBookshelf,
  getMyConfirmedBooks,
  getShelfItemById,
  postShelfItem,
  putShelfItem,
} from "./bookshelf.controller.ts";
import { deleteNoteById, postNote, putNote } from "./reading-notes.controller.ts";

// 책장과 독서 기록은 본인만 볼 수 있다 (FR-RD-01).
export const bookshelfRouter = Router();
bookshelfRouter.use(requireLogin);
bookshelfRouter.get("/", getBookshelf);
bookshelfRouter.post("/", postShelfItem);
bookshelfRouter.get("/:bookId", getShelfItemById);
bookshelfRouter.put("/:bookId", putShelfItem);
bookshelfRouter.delete("/:bookId", deleteShelfItemById);
bookshelfRouter.post("/:bookId/notes", postNote);

export const readingNotesRouter = Router();
readingNotesRouter.use(requireLogin);
readingNotesRouter.put("/:id", putNote);
readingNotesRouter.delete("/:id", deleteNoteById);

// 구매확정한 도서 중 책장에 담을 수 있는 것
export const confirmedBooksRouter = Router();
confirmedBooksRouter.get("/", requireLogin, getMyConfirmedBooks);
