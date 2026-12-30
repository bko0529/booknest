import type { ResultSetHeader, RowDataPacket } from "mysql2";
import type { PoolConnection } from "mysql2/promise";
import { pool } from "../../db.ts";

export const READING_STATUSES = ["READING", "DONE"] as const;
export type ReadingStatus = (typeof READING_STATUSES)[number];
// 날짜는 "2026-12-22" 모양이다. 기억나지 않아 비워 두었으면 null
export type ReadingState = { status: ReadingStatus; startedOn: string | null; finishedOn: string | null };
type ShelfBook = { bookId: number; isbn: string; title: string; author: string; coverUrl: string | null };
export type ShelfItem = ShelfBook & ReadingState & { noteCount: number };

const BOOK_COLUMNS = "b.id AS bookId, b.isbn, b.title, b.author, b.cover_url AS coverUrl";
const ITEM_COLUMNS = `${BOOK_COLUMNS}, s.status, DATE_FORMAT(s.started_on, '%Y-%m-%d') AS startedOn,
  DATE_FORMAT(s.finished_on, '%Y-%m-%d') AS finishedOn,
  (SELECT COUNT(*) FROM reading_notes n WHERE n.user_id = s.user_id AND n.book_id = s.book_id) AS noteCount`;

export async function countShelf(userId: number): Promise<Record<ReadingStatus, number>> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    "SELECT status, COUNT(*) AS count FROM bookshelf_items WHERE user_id = ? GROUP BY status",
    [userId],
  );
  const count = (status: ReadingStatus) => rows.find((row) => row.status === status)?.count ?? 0;
  return { READING: count("READING"), DONE: count("DONE") };
}

// 다 읽은 책은 최근에 읽은 순서로, 읽는 중인 책은 최근에 담은 순서로 보여준다.
export async function findShelf(userId: number, status: ReadingStatus, page: number, pageSize: number): Promise<ShelfItem[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT ${ITEM_COLUMNS} FROM bookshelf_items s JOIN books b ON b.id = s.book_id
      WHERE s.user_id = ? AND s.status = ? ORDER BY s.finished_on DESC, s.created_at DESC, b.id DESC LIMIT ? OFFSET ?`,
    [userId, status, pageSize, (page - 1) * pageSize],
  );
  return rows as ShelfItem[];
}

// 내 책장에 없는 도서이면 null
export async function findShelfItem(userId: number, bookId: number): Promise<ShelfItem | null> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT ${ITEM_COLUMNS} FROM bookshelf_items s JOIN books b ON b.id = s.book_id WHERE s.user_id = ? AND s.book_id = ?`,
    [userId, bookId],
  );
  return (rows[0] as ShelfItem | undefined) ?? null;
}

export async function insertShelfItem(
  conn: PoolConnection,
  userId: number,
  bookId: number,
  { status, startedOn, finishedOn }: ReadingState,
): Promise<void> {
  await conn.execute(
    "INSERT INTO bookshelf_items (user_id, book_id, status, started_on, finished_on) VALUES (?, ?, ?, ?, ?)",
    [userId, bookId, status, startedOn, finishedOn],
  );
}

export async function updateShelfItem(
  userId: number,
  bookId: number,
  { status, startedOn, finishedOn }: ReadingState,
): Promise<boolean> {
  const [result] = await pool.execute<ResultSetHeader>(
    "UPDATE bookshelf_items SET status = ?, started_on = ?, finished_on = ? WHERE user_id = ? AND book_id = ?",
    [status, startedOn, finishedOn, userId, bookId],
  );
  return result.affectedRows === 1;
}

// 독서 기록도 함께 지워진다 (ON DELETE CASCADE).
export async function deleteShelfItem(userId: number, bookId: number): Promise<boolean> {
  const [result] = await pool.execute<ResultSetHeader>("DELETE FROM bookshelf_items WHERE user_id = ? AND book_id = ?", [
    userId,
    bookId,
  ]);
  return result.affectedRows === 1;
}

// 구매확정한 도서 중 아직 책장에 담지 않은 것. 최근에 구매확정한 순서이다.
export async function findConfirmedBooks(
  userId: number,
  page: number,
  pageSize: number,
): Promise<{ books: ShelfBook[]; total: number }> {
  const from = `FROM order_items oi JOIN orders o ON o.id = oi.order_id
       JOIN products p ON p.id = oi.product_id JOIN books b ON b.id = p.book_id
       LEFT JOIN bookshelf_items s ON s.user_id = o.user_id AND s.book_id = b.id
      WHERE o.user_id = ? AND oi.status = 'CONFIRMED' AND s.book_id IS NULL`;
  const [counts] = await pool.execute<RowDataPacket[]>(`SELECT COUNT(DISTINCT b.id) AS total ${from}`, [userId]);
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT ${BOOK_COLUMNS} ${from} GROUP BY b.id ORDER BY MAX(oi.confirmed_at) DESC, b.id DESC LIMIT ? OFFSET ?`,
    [userId, pageSize, (page - 1) * pageSize],
  );
  return { books: rows as ShelfBook[], total: counts[0]!.total };
}
