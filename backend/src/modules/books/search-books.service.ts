import { findBooks, type SearchOptions } from "./search-books.repository.ts";

const PAGE_SIZE = 20;

// ISBN은 하이픈을 넣어 입력해도 찾는다.
const toTerm = (word: string) => (/^[\d-]*\d[\d-]*$/.test(word) ? word.replaceAll("-", "") : word);

export async function searchBooks(query: string, options: Omit<SearchOptions, "terms">, page: number) {
  const terms = query.split(/\s+/).filter(Boolean).map(toTerm);
  return { ...(await findBooks({ ...options, terms }, page, PAGE_SIZE)), page, pageSize: PAGE_SIZE };
}
