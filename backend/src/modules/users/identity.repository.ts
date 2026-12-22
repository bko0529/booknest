import type { ResultSetHeader, RowDataPacket } from "mysql2";
import type { PoolConnection } from "mysql2/promise";
import { pool } from "../../db.ts";
import type { Person } from "../../external/identity.ts";

export type Purpose = "SIGNUP" | "FIND_EMAIL" | "RESET_PASSWORD" | "CHANGE_PHONE" | "UNLOCK_LOGIN" | "REACTIVATE";

export async function insertVerification(tokenHash: string, purpose: Purpose, person: Person): Promise<void> {
  await pool.execute(
    `INSERT INTO identity_verifications (token_hash, purpose, name, birth_date, phone, expires_at)
     VALUES (?, ?, ?, ?, ?, NOW() + INTERVAL 10 MINUTE)`,
    [tokenHash, purpose, person.name, person.birthDate, person.phone],
  );
}

export async function findUsableVerification(tokenHash: string, purpose: Purpose): Promise<Person | null> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT name, DATE_FORMAT(birth_date, '%Y-%m-%d') AS birthDate, phone
       FROM identity_verifications
      WHERE token_hash = ? AND purpose = ? AND used_at IS NULL AND expires_at > NOW()`,
    [tokenHash, purpose],
  );
  return (rows[0] as Person | undefined) ?? null;
}

// 아직 쓰지 않은 인증만 사용 처리한다. 이미 썼거나 만료됐으면 false.
export async function markVerificationUsed(
  conn: PoolConnection,
  tokenHash: string,
  purpose: Purpose,
): Promise<boolean> {
  const [result] = await conn.execute<ResultSetHeader>(
    `UPDATE identity_verifications SET used_at = NOW()
      WHERE token_hash = ? AND purpose = ? AND used_at IS NULL AND expires_at > NOW()`,
    [tokenHash, purpose],
  );
  return result.affectedRows === 1;
}

export async function deleteExpiredVerifications(): Promise<number> {
  const [result] = await pool.execute<ResultSetHeader>(
    "DELETE FROM identity_verifications WHERE expires_at <= NOW()",
  );
  return result.affectedRows;
}
