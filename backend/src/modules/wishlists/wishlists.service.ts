import { withTransaction } from "../../db.ts";
import { AppError } from "../../middlewares/error.ts";
import { lockUser } from "../users/users.repository.ts";
import { bookExists, findWishedBookIds, insertWish } from "./wishlists.repository.ts";

const MAX_WISHES = 100;

// 이미 등록한 도서이면 그대로 둔다. 버튼을 두 번 눌러도 오류가 나지 않는다.
export async function addWish(userId: number, bookId: number): Promise<void> {
  if (!(await bookExists(bookId))) throw new AppError(404, "BOOK_NOT_FOUND", "도서를 찾을 수 없습니다.");
  await withTransaction(async (conn) => {
    await lockUser(conn, userId);
    const wished = await findWishedBookIds(conn, userId);
    if (wished.includes(bookId)) return;
    if (wished.length >= MAX_WISHES) {
      throw new AppError(
        409,
        "WISHLIST_FULL",
        `관심 도서는 ${MAX_WISHES}권까지 등록할 수 있습니다. 기존 관심 도서를 해제한 뒤 다시 등록해 주세요.`,
      );
    }
    await insertWish(conn, userId, bookId);
  });
}
