import { pool, withTransaction } from "../../db.ts";
import type { BookInfo } from "../../external/book-info.ts";
import { AppError } from "../../middlewares/error.ts";
import { getBookByIsbn } from "../books/book-lookup.service.ts";
import { insertBookIfMissing } from "../books/books.repository.ts";
import { deleteDraft, findDraftBookIdsForUpdate, findDrafts, insertDraft } from "./listing-drafts.repository.ts";

const MAX_DRAFTS = 100;

export const getDrafts = async (userId: number) => ({ books: await findDrafts(userId) });

// 고른 도서를 판매 준비 목록에 담는다 (FR-MK-22). 이미 담은 도서는 그대로 두고, 새로 담은 수를 돌려준다.
export async function addDrafts(userId: number, isbns: string[]): Promise<{ added: number }> {
  const infos: BookInfo[] = [];
  for (const isbn of new Set(isbns)) infos.push(await getBookByIsbn(isbn));
  return withTransaction(async (conn) => {
    const saved = new Set(await findDraftBookIdsForUpdate(conn, userId));
    const before = saved.size;
    for (const info of infos) {
      const { id } = await insertBookIfMissing(conn, info);
      if (saved.has(id)) continue;
      if (saved.size >= MAX_DRAFTS) {
        throw new AppError(409, "DRAFT_LIMIT_EXCEEDED", `판매 준비 목록에는 ${MAX_DRAFTS}권까지 담을 수 있습니다.`);
      }
      await insertDraft(conn, userId, id);
      saved.add(id);
    }
    return { added: saved.size - before };
  });
}

export async function removeDraft(userId: number, bookId: number): Promise<void> {
  if (!(await deleteDraft(pool, userId, bookId))) {
    throw new AppError(404, "DRAFT_NOT_FOUND", "판매 준비 목록에 없는 도서입니다.");
  }
}
