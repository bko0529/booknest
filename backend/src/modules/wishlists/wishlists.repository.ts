import type { ResultSetHeader, RowDataPacket } from "mysql2";
import type { PoolConnection } from "mysql2/promise";
import { pool } from "../../db.ts";
import { type BookCard, CARD_COLUMNS, VISIBLE_NEW } from "../books/book-card.ts";

// targetPrice는 희망 가격이고, 정하지 않았으면 null
export type WishedBook = BookCard & { listPrice: number; targetPrice: number | null };
export type Wisher = { userId: number; targetPrice: number | null };

// 최근 등록한 순서. 지금 파는 상품이 없는 도서도 보여준다.
export async function findWishlist(userId: number): Promise<WishedBook[]> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT ${CARD_COLUMNS}, b.list_price AS listPrice, w.target_price AS targetPrice
       FROM wishlists w JOIN books b ON b.id = w.book_id
       LEFT JOIN products n ON ${VISIBLE_NEW}
      WHERE w.user_id = ? ORDER BY w.created_at DESC, b.id DESC`,
    [userId],
  );
  return rows as WishedBook[];
}

// 관심 도서가 아니면 null
export async function findWish(
  userId: number,
  bookId: number,
): Promise<{ targetPrice: number | null; listPrice: number } | null> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT w.target_price AS targetPrice, b.list_price AS listPrice
       FROM wishlists w JOIN books b ON b.id = w.book_id WHERE w.user_id = ? AND w.book_id = ?`,
    [userId, bookId],
  );
  return (rows[0] as { targetPrice: number | null; listPrice: number } | undefined) ?? null;
}

export async function updateTargetPrice(userId: number, bookId: number, targetPrice: number | null): Promise<boolean> {
  const [result] = await pool.execute<ResultSetHeader>(
    "UPDATE wishlists SET target_price = ? WHERE user_id = ? AND book_id = ?",
    [targetPrice, userId, bookId],
  );
  return result.affectedRows === 1;
}

export async function bookExists(bookId: number): Promise<boolean> {
  const [rows] = await pool.execute<RowDataPacket[]>("SELECT 1 FROM books WHERE id = ?", [bookId]);
  return rows.length > 0;
}

export async function findWishedBookIds(conn: PoolConnection, userId: number): Promise<number[]> {
  const [rows] = await conn.execute<RowDataPacket[]>("SELECT book_id FROM wishlists WHERE user_id = ?", [userId]);
  return rows.map((row) => row.book_id);
}

// 이 도서를 관심 도서로 등록한 회원과 희망 가격
export async function findWishers(conn: PoolConnection, bookId: number): Promise<Wisher[]> {
  const [rows] = await conn.execute<RowDataPacket[]>(
    "SELECT user_id AS userId, target_price AS targetPrice FROM wishlists WHERE book_id = ?",
    [bookId],
  );
  return rows as Wisher[];
}

export async function insertWish(conn: PoolConnection, userId: number, bookId: number): Promise<void> {
  await conn.execute("INSERT INTO wishlists (user_id, book_id) VALUES (?, ?)", [userId, bookId]);
}

export async function deleteWish(userId: number, bookId: number): Promise<void> {
  await pool.execute<ResultSetHeader>("DELETE FROM wishlists WHERE user_id = ? AND book_id = ?", [userId, bookId]);
}
