import { withTransaction } from "../../db.ts";
import { AppError } from "../../middlewares/error.ts";
import { notify } from "../notifications/notifications.service.ts";
import { findWisherIds } from "../wishlists/wishlists.repository.ts";
import {
  addStock,
  type AdminBookDetails,
  type BookChanges,
  findNewBook,
  findNewBooks,
  findTitlesInProgress,
  lockNewProducts,
  lockSoldOut,
  markDeleted,
  resumeSelling,
  type StockFilter,
  stopSelling,
  updateNewBook,
} from "./admin-books.repository.ts";
import { MAX_STOCK } from "./books.schema.ts";
import { checkNewBookPrice } from "./books.service.ts";

const PAGE_SIZE = 20;
// 재고가 이만큼 이하이면 재고 부족이다 (FR-MF-06). 품절도 들어간다.
const LOW_STOCK = 5;

export type StockLevel = "SOLD_OUT" | "LOW";
const stockFilters: Record<StockLevel, StockFilter> = {
  SOLD_OUT: { status: "SOLD_OUT" },
  LOW: { maxStock: LOW_STOCK },
};

const bookNotFound = () => new AppError(404, "BOOK_NOT_FOUND", "도서를 찾을 수 없습니다.");

export async function listBooks(query: string, stock: StockLevel | undefined, page: number) {
  const { books, total } = await findNewBooks(query, stock ? stockFilters[stock] : {}, page, PAGE_SIZE);
  return {
    books: books.map((book) => ({ ...book, lowStock: book.stock <= LOW_STOCK })),
    total,
    page,
    pageSize: PAGE_SIZE,
  };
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

// 품절이던 책이 들어오면 관심 도서로 등록한 회원에게 알린다 (FR-SC-08).
// 알릴 회원은 재고와 함께 찾아 두고, 알림은 재고를 저장한 뒤에 보낸다.
export async function restock(bookId: number, quantity: number) {
  const { added, wisherIds } = await withTransaction(async (conn) => {
    const soldOut = await lockSoldOut(conn, bookId);
    const added = await addStock(conn, bookId, quantity, MAX_STOCK);
    return { added, wisherIds: added && soldOut ? await findWisherIds(conn, bookId) : [] };
  });
  const { title, stock, status } = await getBook(bookId);
  if (!added) {
    throw new AppError(409, "STOCK_LIMIT_EXCEEDED", `재고는 ${MAX_STOCK.toLocaleString("ko-KR")}권까지 둘 수 있습니다.`);
  }
  await notify(wisherIds, {
    type: "WISHLIST",
    title: "관심 도서 재입고",
    content: `「${title}」 새 책이 다시 들어왔습니다.`,
    linkPath: `/books/${bookId}`,
  });
  return { stock, status };
}
