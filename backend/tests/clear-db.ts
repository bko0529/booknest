import type { RowDataPacket } from "mysql2";
import { pool } from "../src/db.ts";

// 테스트용 DB에서 카테고리를 뺀 모든 테이블을 비운다. 테스트 파일끼리 자료가 섞이지 않게 한다.
export async function clearDb(): Promise<void> {
  const conn = await pool.getConnection();
  try {
    const [rows] = await conn.query<RowDataPacket[]>(
      `SELECT DATABASE() AS db, table_name AS name FROM information_schema.tables
        WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE' AND table_name <> 'categories'`,
    );
    if (rows[0]?.db !== "booknest_test") throw new Error("테스트용 DB가 아니어서 비우지 않습니다.");
    // 테이블끼리 이어진 순서를 따지지 않고 지운다.
    await conn.query("SET FOREIGN_KEY_CHECKS = 0");
    for (const { name } of rows) await conn.query("DELETE FROM ??", [name]);
  } finally {
    await conn.query("SET FOREIGN_KEY_CHECKS = 1");
    conn.release();
  }
}
