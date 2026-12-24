import { type BookInfo, findBookInfo } from "../../external/book-info.ts";
import { AppError } from "../../middlewares/error.ts";
import { findBooksByTerms } from "./book-lookup.repository.ts";
import { findBookByIsbn } from "./books.repository.ts";
import { toTerms } from "./search-books.service.ts";

const MAX_RESULTS = 20;

// 저장된 도서가 없을 때만 도서 정보 API를 부른다 (FR-ES-03).
export async function getBookByIsbn(isbn: string): Promise<BookInfo> {
  const saved = await findBookByIsbn(isbn);
  if (saved) {
    const { categoryId: _categoryId, description: _description, toc: _toc, ...book } = saved;
    return book;
  }
  const found = await findBookInfo(isbn);
  if (!found) throw new AppError(404, "BOOK_INFO_NOT_FOUND", "일치하는 도서가 없습니다. ISBN을 다시 확인해 주세요.");
  return found;
}

// ISBN 13자리를 모두 입력하면 그 도서 하나를, 아니면 검색어가 들어 있는 도서를 찾는다.
export async function lookUpBooks(query: string): Promise<BookInfo[]> {
  const isbn = query.replace(/[\s-]/g, "");
  if (/^\d{13}$/.test(isbn)) return [await getBookByIsbn(isbn)];
  return findBooksByTerms(toTerms(query), MAX_RESULTS);
}
