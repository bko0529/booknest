import type { ResultSetHeader, RowDataPacket } from "mysql2";
import type { PoolConnection } from "mysql2/promise";
import { pool } from "../../db.ts";
import type { Person } from "../../external/identity.ts";

export type Client = "WEB" | "APP";
export type LoginUser = { id: number; nickname: string; role: "USER" | "ADMIN" };
export type Account = LoginUser & {
  passwordHash: string;
  name: string;
  birthDate: string | null;
  phone: string | null;
  status: "ACTIVE" | "DORMANT";
};

export async function findAccountByEmail(email: string): Promise<Account | null> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT id, nickname, role, password_hash AS passwordHash, name,
            DATE_FORMAT(birth_date, '%Y-%m-%d') AS birthDate, phone, status
       FROM users WHERE email = ? AND status <> 'WITHDRAWN'`,
    [email],
  );
  return (rows[0] as Account | undefined) ?? null;
}

// 비밀번호를 비교하기 전에 횟수를 먼저 1 늘린다. 동시에 여러 번 시도해도 limit번만 통과한다.
export async function reserveLoginAttempt(userId: number, limit: number): Promise<boolean> {
  const [result] = await pool.execute<ResultSetHeader>(
    "UPDATE users SET login_fail_count = login_fail_count + 1 WHERE id = ? AND login_fail_count < ?",
    [userId, limit],
  );
  return result.affectedRows === 1;
}

export async function getLoginFailCount(userId: number): Promise<number> {
  const [rows] = await pool.execute<RowDataPacket[]>("SELECT login_fail_count AS count FROM users WHERE id = ?", [
    userId,
  ]);
  return rows[0]?.count ?? 0;
}

export async function resetLoginFailCount(conn: Pick<PoolConnection, "execute">, userId: number): Promise<void> {
  await conn.execute("UPDATE users SET login_fail_count = 0 WHERE id = ?", [userId]);
}

export async function reactivateUser(conn: PoolConnection, userId: number): Promise<void> {
  await conn.execute("UPDATE users SET status = 'ACTIVE' WHERE id = ? AND status = 'DORMANT'", [userId]);
}

// 비밀번호를 비교하는 사이에 비밀번호가 재설정됐으면 false.
export async function updateLastActive(conn: PoolConnection, userId: number, passwordHash: string): Promise<boolean> {
  const [result] = await conn.execute<ResultSetHeader>(
    "UPDATE users SET last_active_at = NOW() WHERE id = ? AND password_hash = ?",
    [userId, passwordHash],
  );
  return result.affectedRows === 1;
}

export async function findAccountByPerson(person: Person): Promise<{ id: number; email: string } | null> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT id, email FROM users
      WHERE phone = ? AND name = ? AND birth_date = ? AND status <> 'WITHDRAWN'`,
    [person.phone, person.name, person.birthDate],
  );
  return (rows[0] as { id: number; email: string } | undefined) ?? null;
}

// 본인인증을 마쳤으므로 로그인 실패 횟수도 초기화한다.
export async function updatePassword(conn: PoolConnection, userId: number, passwordHash: string): Promise<boolean> {
  const [result] = await conn.execute<ResultSetHeader>(
    "UPDATE users SET password_hash = ?, login_fail_count = 0 WHERE id = ? AND status <> 'WITHDRAWN'",
    [passwordHash, userId],
  );
  return result.affectedRows === 1;
}

export async function deleteUserSessions(conn: PoolConnection, userId: number): Promise<void> {
  await conn.execute("DELETE FROM sessions WHERE user_id = ?", [userId]);
}

export async function insertSession(
  conn: PoolConnection,
  userId: number,
  tokenHash: string,
  client: Client,
  minutes: number,
): Promise<void> {
  await conn.execute(
    `INSERT INTO sessions (user_id, token_hash, client, expires_at)
     VALUES (?, ?, ?, NOW() + INTERVAL ? MINUTE)`,
    [userId, tokenHash, client, minutes],
  );
}

// 최종 접속일은 하루에 한 번만 갱신한다 (FR-UM-08).
const ACTIVE_LONG_AGO = "(last_active_at IS NULL OR last_active_at <= NOW() - INTERVAL 1 DAY)";

export async function refreshLastActive(userId: number): Promise<void> {
  await pool.execute(`UPDATE users SET last_active_at = NOW() WHERE id = ? AND status = 'ACTIVE' AND ${ACTIVE_LONG_AGO}`, [
    userId,
  ]);
}

export type SessionUser = { user: LoginUser; activeLongAgo: boolean };

export async function findSessionUser(tokenHash: string, client: Client): Promise<SessionUser | null> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT u.id, u.nickname, u.role, ${ACTIVE_LONG_AGO} AS activeLongAgo
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ? AND s.client = ? AND s.expires_at > NOW() AND u.status = 'ACTIVE'`,
    [tokenHash, client],
  );
  if (!rows[0]) return null;
  const { activeLongAgo, ...user } = rows[0];
  return { user: user as LoginUser, activeLongAgo: activeLongAgo === 1 };
}

export async function extendSession(tokenHash: string, minutes: number): Promise<void> {
  await pool.execute(
    "UPDATE sessions SET expires_at = NOW() + INTERVAL ? MINUTE WHERE token_hash = ? AND expires_at > NOW()",
    [minutes, tokenHash],
  );
}

export async function deleteSession(tokenHash: string): Promise<void> {
  await pool.execute("DELETE FROM sessions WHERE token_hash = ?", [tokenHash]);
}

export async function deleteExpiredSessions(): Promise<number> {
  const [result] = await pool.execute<ResultSetHeader>("DELETE FROM sessions WHERE expires_at <= NOW()");
  return result.affectedRows;
}
