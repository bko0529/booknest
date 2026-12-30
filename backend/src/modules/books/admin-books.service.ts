import { withTransaction } from "../../db.ts";
import { AppError } from "../../middlewares/error.ts";
import { findWishers } from "../wishlists/wishlists.repository.ts";
import { notifyPriceDrop, notifyRestocked } from "../wishlists/wishlists.service.ts";
import {
  addStock,
  type AdminBookDetails,
  type BookChanges,
  findNewBook,
  findNewBooks,
  findTitlesInProgress,
  lockNewProduct,
  lockNewProducts,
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

// 판매 중인 새 책의 가격을 내렸으면 희망 가격이 된 회원에게 알린다 (FR-SC-11).
export async function editBook(bookId: number, changes: BookChanges): Promise<void> {
  const { title, listPrice } = await getBook(bookId);
  checkNewBookPrice(listPrice, changes.price);
  const { previous, wishers } = await withTransaction(async (conn) => {
    const previous = await lockNewProduct(conn, bookId);
    if (!previous || !(await updateNewBook(conn, bookId, listPrice, changes))) {
      throw new AppError(409, "BOOK_CHANGED", "그사이 도서가 바뀌었습니다. 새로고침한 뒤 다시 시도해 주세요.");
    }
    const lowered = previous.status === "ON_SALE" && changes.price < previous.price;
    return { previous, wishers: lowered ? await findWishers(conn, bookId) : [] };
  });
  await notifyPriceDrop(wishers, { type: "NEW", bookId, title, price: changes.price }, previous.price);
}

// 품절이던 책이 들어오면 관심 도서로 등록한 회원에게 알린다 (FR-SC-08).
// 알릴 회원은 재고와 함께 찾아 두고, 알림은 재고를 저장한 뒤에 보낸다.
export async function restock(bookId: number, quantity: number) {
  const { added, wishers } = await withTransaction(async (conn) => {
    const soldOut = (await lockNewProduct(conn, bookId))?.status === "SOLD_OUT";
    const added = await addStock(conn, bookId, quantity, MAX_STOCK);
    return { added, wishers: added && soldOut ? await findWishers(conn, bookId) : [] };
  });
  const { title, price, stock, status } = await getBook(bookId);
  if (!added) {
    throw new AppError(409, "STOCK_LIMIT_EXCEEDED", `재고는 ${MAX_STOCK.toLocaleString("ko-KR")}권까지 둘 수 있습니다.`);
  }
  await notifyRestocked(wishers, { bookId, title, price });
  return { stock, status };
}
