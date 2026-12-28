import type { ResultSetHeader, RowDataPacket } from "mysql2";
import type { PoolConnection } from "mysql2/promise";
import { pool } from "../../db.ts";
import type { Grade } from "./buyback-prices.repository.ts";

export type WaitingItem = {
  id: number;
  bookId: number;
  title: string;
  isbn: string;
  coverUrl: string | null;
  requestId: number;
  requestNo: string;
  grade: Grade;
  // 회원에게 산 금액
  boughtPrice: number;
  listPrice: number;
  // 판매 중인 새 책이 없으면 null
  newPrice: number | null;
};

// 매입이 확정됐지만 아직 상품으로 등록하지 않은 책
const WAITING = `FROM buyback_items i
  JOIN buyback_requests r ON r.id = i.request_id AND r.status IN ('CONFIRMED', 'COMPLETED')
  JOIN books b ON b.id = i.book_id
  LEFT JOIN products n ON n.book_id = b.id AND n.type = 'NEW' AND n.status = 'ON_SALE'
 WHERE i.decision = 'ACCEPTED' AND NOT EXISTS (SELECT 1 FROM products p WHERE p.buyback_item_id = i.id)`;
const ITEM = `SELECT i.id, b.id AS bookId, b.title, b.isbn, b.cover_url AS coverUrl, r.id AS requestId, r.request_no AS requestNo,
  i.judged_grade AS grade, i.final_price AS boughtPrice, b.list_price AS listPrice, n.price AS newPrice`;

export async function findWaitingItems(page: number, pageSize: number): Promise<{ items: WaitingItem[]; total: number }> {
  const [counts] = await pool.query<RowDataPacket[]>(`SELECT COUNT(*) AS total ${WAITING}`);
  const [rows] = await pool.query<RowDataPacket[]>(`${ITEM} ${WAITING} ORDER BY i.id LIMIT ? OFFSET ?`, [
    pageSize,
    (page - 1) * pageSize,
  ]);
  return { items: rows as WaitingItem[], total: counts[0]!.total };
}

// 같은 책을 동시에 등록하지 못하게 잠근다.
export async function lockWaitingItem(conn: PoolConnection, id: number): Promise<WaitingItem | null> {
  await conn.execute("SELECT id FROM buyback_items WHERE id = ? FOR UPDATE", [id]);
  const [rows] = await conn.execute<RowDataPacket[]>(`${ITEM} ${WAITING} AND i.id = ?`, [id]);
  return (rows[0] as WaitingItem | undefined) ?? null;
}

export async function insertBuybackProduct(conn: PoolConnection, item: WaitingItem, price: number): Promise<number> {
  const [result] = await conn.execute<ResultSetHeader>(
    "INSERT INTO products (book_id, type, grade, price, buyback_item_id) VALUES (?, 'BUYBACK', ?, ?, ?)",
    [item.bookId, item.grade, price, item.id],
  );
  return result.insertId;
}
