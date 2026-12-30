import { readShelf, type SeenBook } from "../../external/ai.ts";
import { type BookInfo, searchBookInfo } from "../../external/book-info.ts";
import { AppError } from "../../middlewares/error.ts";
import { checkImageType } from "../../uploads.ts";
import { findBooksByTerms } from "../books/book-lookup.repository.ts";
import { withAi } from "./ai-usage.service.ts";

export const MAX_CANDIDATES = 20;

// 띄어쓰기와 문장 부호가 달라도 같은 글자로 본다.
const plain = (text: string) => text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

// 제목이 같거나 부제만 다른 책 중에서 고른다. 저자가 맞는 책, 제목이 똑같은 책 순서이다.
export function pickBook({ title, author }: SeenBook, books: BookInfo[]): BookInfo | null {
  const wanted = plain(title);
  if (!wanted) return null;
  const sameAuthor = (book: BookInfo) => author !== null && plain(author) !== "" && plain(book.author).includes(plain(author));
  const score = (book: BookInfo) => (sameAuthor(book) ? 2 : 0) + (plain(book.title) === wanted ? 1 : 0);
  const matched = books.filter((book) => plain(book.title).startsWith(wanted));
  return matched.sort((a, b) => score(b) - score(a))[0] ?? null;
}

// 저장된 도서에서 먼저 찾고, 없으면 도서 정보 API에서 찾는다. API가 답하지 않으면 못 찾은 책으로 둔다.
async function findBook(seen: SeenBook): Promise<BookInfo | null> {
  const terms = seen.title.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  if (terms.length === 0) return null;
  const saved = pickBook(seen, await findBooksByTerms(terms, MAX_CANDIDATES));
  return saved ?? pickBook(seen, await searchBookInfo(seen.title).catch(() => []));
}

// 책장 사진에서 책을 찾아 후보로 보여준다 (FR-MK-22). 사진은 저장하지 않는다.
export async function findShelfBooks(userId: number, images: Buffer[]): Promise<{ candidates: BookInfo[]; notFound: string[] }> {
  const data = images[0];
  if (!data) throw new AppError(400, "IMAGE_REQUIRED", "책장 사진을 올려 주세요.");
  const photo = { type: checkImageType(data), data };
  const seen = await withAi(userId, "SHELF", () => readShelf(photo));
  const candidates = new Map<string, BookInfo>();
  const notFound = new Set<string>();
  for (const book of seen) {
    if (candidates.size === MAX_CANDIDATES) break;
    const found = await findBook(book);
    if (found) candidates.set(found.isbn, found);
    else if (book.title.trim() && notFound.size < MAX_CANDIDATES) notFound.add(book.title.trim().slice(0, 100));
  }
  return { candidates: [...candidates.values()], notFound: [...notFound] };
}
