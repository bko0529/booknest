import type { ResultSetHeader, RowDataPacket } from "mysql2";
import type { PoolConnection } from "mysql2/promise";
import { pool } from "../../db.ts";

export type DraftBook = {
  bookId: number;
  isbn: string;
  title: string;
  author: string;
  publisher: string;
  listPrice: number;
  coverUrl: string | null;
};

// 최근에 담은 순서
export async function findDrafts(userId: number): Promise<DraftBook[]> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT b.id AS bookId, b.isbn, b.title, b.author, b.publisher, b.list_price AS listPrice, b.cover_url AS coverUrl
       FROM listing_drafts d JOIN books b ON b.id = d.book_id
      WHERE d.user_id = ? ORDER BY d.created_at DESC, b.title, b.id`,
    [userId],
  );
  return rows as DraftBook[];
}

// 동시에 담아도 한도를 넘지 않게 회원을 잠근다.
export async function findDraftBookIdsForUpdate(conn: PoolConnection, userId: number): Promise<number[]> {
  await conn.execute("SELECT id FROM users WHERE id = ? FOR UPDATE", [userId]);
  const [rows] = await conn.execute<RowDataPacket[]>("SELECT book_id AS bookId FROM listing_drafts WHERE user_id = ?", [userId]);
  return rows.map((row) => row.bookId);
}

export async function insertDraft(conn: PoolConnection, userId: number, bookId: number): Promise<void> {
  await conn.execute("INSERT INTO listing_drafts (user_id, book_id) VALUES (?, ?)", [userId, bookId]);
}

export async function deleteDraft(conn: Pick<PoolConnection, "execute">, userId: number, bookId: number): Promise<boolean> {
  const [result] = await conn.execute<ResultSetHeader>("DELETE FROM listing_drafts WHERE user_id = ? AND book_id = ?", [
    userId,
    bookId,
  ]);
  return result.affectedRows === 1;
}
