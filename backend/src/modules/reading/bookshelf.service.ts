import { withTransaction } from "../../db.ts";
import { koreanDate } from "../../format-date.ts";
import { AppError } from "../../middlewares/error.ts";
import { getBookByIsbn } from "../books/book-lookup.service.ts";
import { insertBookIfMissing } from "../books/books.repository.ts";
import {
  countShelf,
  deleteShelfItem,
  findConfirmedBooks,
  findShelf,
  findShelfItem,
  insertShelfItem,
  type ReadingState,
  type ReadingStatus,
  updateShelfItem,
} from "./bookshelf.repository.ts";
import { findNotes } from "./reading-notes.repository.ts";

const PAGE_SIZE = 20;

export const notOnShelf = () => new AppError(404, "SHELF_ITEM_NOT_FOUND", "내 책장에 없는 도서입니다.");

export async function getShelf(userId: number, status: ReadingStatus, page: number) {
  const [counts, items] = await Promise.all([countShelf(userId), findShelf(userId, status, page, PAGE_SIZE)]);
  return { status, counts, items, total: counts[status], page, pageSize: PAGE_SIZE };
}

export async function getShelfItem(userId: number, bookId: number) {
  const item = await findShelfItem(userId, bookId);
  if (!item) throw notOnShelf();
  return { ...item, notes: await findNotes(userId, bookId) };
}

export async function getConfirmedBooks(userId: number, page: number) {
  return { ...(await findConfirmedBooks(userId, page, PAGE_SIZE)), page, pageSize: PAGE_SIZE };
}

// 읽는 중으로 담으면 시작한 날을, 다 읽음으로 담으면 다 읽은 날을 오늘로 저장한다 (FR-RD-01). 날짜는 나중에 고칠 수 있다.
export async function addToShelf(userId: number, isbn: string, status: ReadingStatus): Promise<{ bookId: number }> {
  const info = await getBookByIsbn(isbn);
  const today = koreanDate(new Date());
  const state = status === "READING" ? { startedOn: today, finishedOn: null } : { startedOn: null, finishedOn: today };
  try {
    return await withTransaction(async (conn) => {
      const { id } = await insertBookIfMissing(conn, info);
      await insertShelfItem(conn, userId, id, { status, ...state });
      return { bookId: id };
    });
  } catch (error) {
    if ((error as { code?: string }).code !== "ER_DUP_ENTRY") throw error;
    throw new AppError(409, "ALREADY_ON_SHELF", "이미 내 책장에 담은 도서입니다.");
  }
}

export async function changeReading(userId: number, bookId: number, state: ReadingState): Promise<void> {
  const { status, startedOn, finishedOn } = state;
  const invalid = (message: string) => new AppError(400, "INVALID_READING_DATE", message);
  const today = koreanDate(new Date());
  if ((startedOn ?? "") > today || (finishedOn ?? "") > today) throw invalid("오늘보다 뒤의 날짜는 입력할 수 없습니다.");
  if (status === "READING" && finishedOn) throw invalid("다 읽은 날은 다 읽음으로 표시할 때만 입력할 수 있습니다.");
  if (startedOn && finishedOn && finishedOn < startedOn) throw invalid("다 읽은 날은 읽기 시작한 날보다 빠를 수 없습니다.");
  if (!(await updateShelfItem(userId, bookId, state))) throw notOnShelf();
}

export async function removeFromShelf(userId: number, bookId: number): Promise<void> {
  if (!(await deleteShelfItem(userId, bookId))) throw notOnShelf();
}
