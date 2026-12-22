import { findBestsellers, findNewReleases, findRecentUsedBooks } from "./featured-books.repository.ts";

const COUNT = 10;

// 메인 화면에 보여줄 도서 (FR-SC-01)
export async function getFeaturedBooks() {
  const [bestsellers, newReleases, usedBooks] = await Promise.all([
    findBestsellers(COUNT),
    findNewReleases(COUNT),
    findRecentUsedBooks(COUNT),
  ]);
  return { bestsellers, newReleases, usedBooks };
}
