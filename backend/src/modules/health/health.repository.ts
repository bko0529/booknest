import type { RowDataPacket } from "mysql2";
import { pool } from "../../db.ts";

export async function countTables(): Promise<number> {
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT COUNT(*) AS count FROM information_schema.tables WHERE table_schema = DATABASE()",
  );
  return Number(rows[0]?.count ?? 0);
}
