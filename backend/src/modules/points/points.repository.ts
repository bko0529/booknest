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
  history: { userId: number; amount: number; reason: "USE" | "RESTORE"; orderId: number },
): Promise<void> {
  await conn.execute("INSERT INTO point_histories (user_id, amount, reason, order_id) VALUES (?, ?, ?, ?)", [
    history.userId,
    history.amount,
    history.reason,
    history.orderId,
  ]);
}
