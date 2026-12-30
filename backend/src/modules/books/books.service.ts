import { withTransaction } from "../../db.ts";
import { findBookInfo } from "../../external/book-info.ts";
import { AppError } from "../../middlewares/error.ts";
import { findWishers } from "../wishlists/wishlists.repository.ts";
import { notifyListed } from "../wishlists/wishlists.service.ts";
import {
  type BookDetails,
  categoryExists,
  findBookByIsbn,
  insertNewProduct,
  isDuplicateNewProduct,
  isNewBookRegistered,
  restoreNewProduct,
  saveBook,
} from "./books.repository.ts";

const alreadyRegistered = () =>
  new AppError(409, "BOOK_ALREADY_REGISTERED", "이미 새 책으로 등록된 ISBN입니다.");

// 도서 등록 화면에 채울 기본 정보를 찾는다. 이미 저장된 도서 정보가 있으면 그 내용을 먼저 쓴다.
export async function lookUpBook(isbn: string): Promise<BookDetails> {
  if (await isNewBookRegistered(isbn)) throw alreadyRegistered();
  const saved = await findBookByIsbn(isbn);
  const info = await findBookInfo(isbn);
  if (!saved && !info) {
    throw new AppError(404, "BOOK_INFO_NOT_FOUND", "일치하는 도서가 없습니다. ISBN을 다시 확인해 주세요.");
  }
  if (!saved) return { ...info!, categoryId: null, description: null, toc: null };
  return {
    ...saved,
    publishedDate: saved.publishedDate ?? info?.publishedDate ?? null,
    coverUrl: saved.coverUrl ?? info?.coverUrl ?? null,
  };
}

// 판매가는 정가의 90% 이상, 정가 이하만 받는다.
export function checkNewBookPrice(listPrice: number, price: number): void {
  const lowest = Math.ceil((listPrice * 9) / 10);
  if (price >= lowest && price <= listPrice) return;
  const won = (value: number) => `${value.toLocaleString("ko-KR")}원`;
  throw new AppError(
    400,
    "PRICE_OUT_OF_RANGE",
    `판매가는 정가의 90% 이상, 정가 이하여야 합니다. (${won(lowest)}~${won(listPrice)})`,
  );
}

export type NewBook = BookDetails & { categoryId: number; price: number; stock: number };

// 새 책이 희망 가격 이하이면 관심 도서로 등록한 회원에게 알린다 (FR-SC-11).
export async function registerBook(input: NewBook): Promise<{ id: number }> {
  checkNewBookPrice(input.listPrice, input.price);
  if (!(await categoryExists(input.categoryId))) {
    throw new AppError(400, "INVALID_CATEGORY", "카테고리를 다시 선택해 주세요.");
  }
  try {
    const { id, wishers } = await withTransaction(async (conn) => {
      const id = await saveBook(conn, input);
      if (!(await restoreNewProduct(conn, id, input.price, input.stock))) {
        await insertNewProduct(conn, id, input.price, input.stock);
      }
      return { id, wishers: input.stock > 0 ? await findWishers(conn, id) : [] };
    });
    await notifyListed(wishers, { type: "NEW", bookId: id, title: input.title, price: input.price });
    return { id };
  } catch (error) {
    // 이미 등록된 도서이면 위에서 바꾼 도서 정보도 함께 되돌아간다.
    if (isDuplicateNewProduct(error)) throw alreadyRegistered();
    throw error;
  }
}
