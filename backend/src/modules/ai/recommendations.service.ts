import { findContact } from "../../contact-check.ts";
import { recommendBooks } from "../../external/ai.ts";
import { AppError } from "../../middlewares/error.ts";
import { withAi } from "./ai-usage.service.ts";
import { findSellingBooks, type SellingBook } from "./recommendations.repository.ts";

const MAX_BOOKS = 5;
// AI에 한 번에 보여줄 도서 수. 모두 보내면 느리고 비싸므로 회원의 글에 가까운 도서만 추린다.
const MAX_CHOICES = 100;
const MAX_WORDS = 20;
const MAX_DESCRIPTION = 200;
const MAX_REASON = 200;

type Recommendation = Omit<SellingBook, "description" | "category"> & { reason: string };

// 판매 중이고 예산에 맞는 도서 중에서 AI가 고른다 (FR-SC-12). 알맞은 도서가 없으면 빈 배열
export async function recommend(userId: number, wish: string, budget: number): Promise<{ books: Recommendation[] }> {
  const contact = findContact(wish);
  if (contact) {
    throw new AppError(400, "CONTACT_NOT_ALLOWED", `개인정보 보호를 위해 ${contact}를 지우고 다시 물어봐 주세요.`);
  }
  const words = [...new Set(wish.split(/[^\p{L}\p{N}]+/u).filter((word) => word.length >= 2))].slice(0, MAX_WORDS);
  const selling = await findSellingBooks(userId, budget, words, MAX_CHOICES);
  // 예산에 맞는 도서가 없으면 AI에 묻지 않고 횟수도 세지 않는다.
  if (selling.length === 0) return { books: [] };
  const choices = selling.map(({ id, title, author, category, description }) => ({
    id, title, author, category, description: description && description.slice(0, MAX_DESCRIPTION),
  }));
  const answers = await withAi(userId, "SEARCH", () => recommendBooks(wish, choices, MAX_BOOKS));

  // AI가 목록에 없는 책이나 같은 책을 여러 번 답해도 보여주지 않는다.
  const left = new Map(selling.map(({ description: _description, category: _category, ...book }) => [book.id, book]));
  const books = answers.flatMap(({ id, reason }) => {
    const book = left.get(id);
    left.delete(id);
    return book ? [{ ...book, reason: reason.trim().slice(0, MAX_REASON) }] : [];
  });
  return { books: books.slice(0, MAX_BOOKS) };
}
