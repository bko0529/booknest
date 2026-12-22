import { AppError } from "../../middlewares/error.ts";
import {
  findBookDetail,
  findBuybackProducts,
  findMemberProducts,
  findNewProduct,
} from "./book-detail.repository.ts";

// 도서 정보와 유형별 판매 목록 (FR-SC-05, FR-SC-06). 지금 파는 상품이 없어도 도서 정보는 보여준다.
export async function getBookDetail(bookId: number) {
  const book = await findBookDetail(bookId);
  if (!book) throw new AppError(404, "BOOK_NOT_FOUND", "도서를 찾을 수 없습니다.");
  const [newProduct, buybackProducts, memberProducts] = await Promise.all([
    findNewProduct(bookId),
    findBuybackProducts(bookId),
    findMemberProducts(bookId),
  ]);
  return { ...book, newProduct, buybackProducts, memberProducts };
}
