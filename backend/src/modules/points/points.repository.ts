import type { ResultSetHeader, RowDataPacket } from "mysql2";
import type { PoolConnection } from "mysql2/promise";
import { pool } from "../../db.ts";

export async function findPointBalance(
  userId: number,
  conn: Pick<PoolConnection, "execute"> = pool,
): Promise<number> {
  const [rows] = await conn.execute<RowDataPacket[]>("SELECT point_balance AS balance FROM users WHERE id = ?", [
    userId,
  ]);
  return rows[0]?.balance ?? 0;
}

// 잔액이 충분할 때만 뺀다. 모자라면 false
export async function subtractPoints(conn: PoolConnection, userId: number, amount: number): Promise<boolean> {
  const [result] = await conn.execute<ResultSetHeader>(
    "UPDATE users SET point_balance = point_balance - ? WHERE id = ? AND point_balance >= ?",
    [amount, userId, amount],
  );
  return result.affectedRows === 1;
}

export async function addPoints(conn: PoolConnection, userId: number, amount: number): Promise<void> {
  await conn.execute("UPDATE users SET point_balance = point_balance + ? WHERE id = ?", [amount, userId]);
}

// 지급은 +, 사용은 -로 남긴다.
export async function insertPointHistory(
  conn: PoolConnection,
  history: { userId: number; amount: number } & (
    | { reason: "USE" | "RESTORE" | "PURCHASE"; orderId: number }
    | { reason: "BUYBACK"; buybackRequestId: number }
    | { reason: "EXPIRE" }
  ),
): Promise<void> {
  await conn.execute("INSERT INTO point_histories (user_id, amount, reason, order_id, buyback_request_id) VALUES (?, ?, ?, ?, ?)", [
    history.userId,
    history.amount,
    history.reason,
    "orderId" in history ? history.orderId : null,
    "buybackRequestId" in history ? history.buybackRequestId : null,
  ]);
}

export type PointHistory = {
  id: number;
  amount: number;
  reason: "SIGNUP" | "PURCHASE" | "BUYBACK" | "USE" | "RESTORE" | "EXPIRE";
  orderId: number | null;
  orderNo: string | null;
  createdAt: Date;
};

// 최근 내역부터 보여준다. 결제하지 않은 주문은 주문 내역에 없으므로 주문 번호를 알려주지 않는다.
export async function findPointHistories(
  userId: number,
  page: number,
  pageSize: number,
): Promise<{ histories: PointHistory[]; total: number }> {
  const [counts] = await pool.execute<RowDataPacket[]>(
    "SELECT COUNT(*) AS total FROM point_histories WHERE user_id = ?",
    [userId],
  );
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT ph.id, ph.amount, ph.reason, o.id AS orderId, o.order_no AS orderNo, ph.created_at AS createdAt
       FROM point_histories ph LEFT JOIN orders o ON o.id = ph.order_id AND o.status = 'PAID'
      WHERE ph.user_id = ? ORDER BY ph.id DESC LIMIT ? OFFSET ?`,
    [userId, pageSize, (page - 1) * pageSize],
  );
  return { histories: rows as PointHistory[], total: counts[0]!.total };
}
