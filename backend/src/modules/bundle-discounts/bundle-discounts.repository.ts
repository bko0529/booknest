import type { RowDataPacket } from "mysql2";
import { pool } from "../../db.ts";

export async function findBundleDiscount(userId: number): Promise<number | null> {
  const [rows] = await pool.execute<RowDataPacket[]>("SELECT bundle_discount AS amount FROM users WHERE id = ?", [userId]);
  return rows[0]?.amount ?? null;
}

export async function updateBundleDiscount(userId: number, amount: number | null): Promise<void> {
  await pool.execute("UPDATE users SET bundle_discount = ? WHERE id = ?", [amount, userId]);
}
