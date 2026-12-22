import type { ResultSetHeader, RowDataPacket } from "mysql2";
import type { PoolConnection } from "mysql2/promise";
import { pool } from "../../db.ts";
import { type BookCard, CARD_COLUMNS, VISIBLE_NEW } from "../books/book-card.ts";

// 최근 등록한 순서. 지금 파는 상품이 없는 도서도 보여준다.
export async function findWishlist(userId: number): Promise<BookCard[]> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT ${CARD_COLUMNS}
       FROM wishlists w JOIN books b ON b.id = w.book_id
       LEFT JOIN products n ON ${VISIBLE_NEW}
      WHERE w.user_id = ? ORDER BY w.created_at DESC, b.id DESC`,
    [userId],
  );
  return rows as BookCard[];
}

export async function isWished(userId: number, bookId: number): Promise<boolean> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    "SELECT 1 FROM wishlists WHERE user_id = ? AND book_id = ?",
    [userId, bookId],
  );
  return rows.length > 0;
}

export async function bookExists(bookId: number): Promise<boolean> {
  const [rows] = await pool.execute<RowDataPacket[]>("SELECT 1 FROM books WHERE id = ?", [bookId]);
  return rows.length > 0;
}

export async function findWishedBookIds(conn: PoolConnection, userId: number): Promise<number[]> {
  const [rows] = await conn.execute<RowDataPacket[]>("SELECT book_id FROM wishlists WHERE user_id = ?", [userId]);
  return rows.map((row) => row.book_id);
}

// 이 도서를 관심 도서로 등록한 회원
export async function findWisherIds(conn: PoolConnection, bookId: number): Promise<number[]> {
  const [rows] = await conn.execute<RowDataPacket[]>("SELECT user_id FROM wishlists WHERE book_id = ?", [bookId]);
  return rows.map((row) => row.user_id);
}

export async function insertWish(conn: PoolConnection, userId: number, bookId: number): Promise<void> {
  await conn.execute("INSERT INTO wishlists (user_id, book_id) VALUES (?, ?)", [userId, bookId]);
}

export async function deleteWish(userId: number, bookId: number): Promise<void> {
  await pool.execute<ResultSetHeader>("DELETE FROM wishlists WHERE user_id = ? AND book_id = ?", [userId, bookId]);
}
