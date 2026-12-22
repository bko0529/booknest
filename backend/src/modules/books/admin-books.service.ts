import { withTransaction } from "../../db.ts";
import { AppError } from "../../middlewares/error.ts";
import {
  type AdminBookDetails,
  type BookChanges,
  findNewBook,
  findNewBooks,
  findTitlesInProgress,
  lockNewProducts,
  markDeleted,
  resumeSelling,
  stopSelling,
  updateNewBook,
} from "./admin-books.repository.ts";
import { checkNewBookPrice } from "./books.service.ts";

const PAGE_SIZE = 20;

const bookNotFound = () => new AppError(404, "BOOK_NOT_FOUND", "도서를 찾을 수 없습니다.");

export async function listBooks(query: string, page: number) {
  return { ...(await findNewBooks(query, page, PAGE_SIZE)), page, pageSize: PAGE_SIZE };
}

export async function getBook(bookId: number): Promise<AdminBookDetails> {
  const book = await findNewBook(bookId);
  if (!book) throw bookNotFound();
  return book;
}

// 고른 도서 중 바꿀 수 있는 것만 바꾸고 바뀐 수를 돌려준다. 하나도 못 바꾸면 409이다.
export async function changeSaleStatus(bookIds: number[], status: "STOPPED" | "ON_SALE"): Promise<number> {
  const changed = status === "STOPPED" ? await stopSelling(bookIds) : await resumeSelling(bookIds);
  if (changed > 0) return changed;
  throw status === "STOPPED"
    ? new AppError(409, "NOT_ON_SALE", "판매 중지할 수 있는 도서가 없습니다.")
    : new AppError(409, "NOT_STOPPED", "판매 중지된 도서가 없습니다.");
}

// 새 책 상품만 삭제 상태로 바꾼다. 도서 정보와 중고 상품은 남는다. 하나라도 삭제할 수 없으면 모두 그대로 둔다.
export async function deleteBooks(bookIds: number[]): Promise<number> {
  return withTransaction(async (conn) => {
    const productIds = await lockNewProducts(conn, bookIds);
    if (productIds.length === 0) throw bookNotFound();
    const titles = await findTitlesInProgress(conn, productIds);
    if (titles.length > 0) {
      const others = titles.length > 1 ? ` 외 ${titles.length - 1}권` : "";
      throw new AppError(
        409,
        "BOOK_HAS_ORDERS",
        `처리 중인 주문이 있어 삭제할 수 없습니다. 판매 중지로 바꿔 주세요. (${titles[0]}${others})`,
      );
    }
    await markDeleted(conn, productIds);
    return productIds.length;
  });
}

export async function editBook(bookId: number, changes: BookChanges): Promise<void> {
  const { listPrice } = await getBook(bookId);
  checkNewBookPrice(listPrice, changes.price);
  if (!(await updateNewBook(bookId, listPrice, changes))) {
    throw new AppError(409, "BOOK_CHANGED", "그사이 도서가 바뀌었습니다. 새로고침한 뒤 다시 시도해 주세요.");
  }
}
