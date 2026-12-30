import type { ResultSetHeader, RowDataPacket } from "mysql2";
import type { PoolConnection } from "mysql2/promise";
import { pool } from "../../db.ts";

export type AiFeature = "SEARCH" | "LISTING" | "GRADE" | "SHELF";

export async function hasAgreed(userId: number, version: string): Promise<boolean> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    "SELECT 1 FROM user_agreements WHERE user_id = ? AND type = 'AI_SEND' AND version = ?",
    [userId, version],
  );
  return rows.length > 0;
}

// 이미 동의했으면 처음 동의한 시각을 그대로 둔다.
export async function saveAgreement(userId: number, version: string): Promise<void> {
  await pool.execute(
    `INSERT INTO user_agreements (user_id, type, version) VALUES (?, 'AI_SEND', ?)
     ON DUPLICATE KEY UPDATE version = VALUES(version)`,
    [userId, version],
  );
}

// 동시에 여러 번 눌러도 횟수를 넘지 않게, 회원을 잠그고 세어 본다.
export async function countUsagesForUpdate(conn: PoolConnection, userId: number, since: Date): Promise<number> {
  await conn.execute("SELECT id FROM users WHERE id = ? FOR UPDATE", [userId]);
  const [rows] = await conn.execute<RowDataPacket[]>(
    "SELECT COUNT(*) AS count FROM ai_usages WHERE user_id = ? AND created_at >= ?",
    [userId, since],
  );
  return rows[0]!.count;
}

export async function insertUsage(conn: PoolConnection, userId: number, feature: AiFeature): Promise<number> {
  const [result] = await conn.execute<ResultSetHeader>("INSERT INTO ai_usages (user_id, feature) VALUES (?, ?)", [
    userId,
    feature,
  ]);
  return result.insertId;
}

export async function deleteUsage(id: number): Promise<void> {
  await pool.execute("DELETE FROM ai_usages WHERE id = ?", [id]);
}
