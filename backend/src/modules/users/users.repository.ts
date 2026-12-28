import type { ResultSetHeader, RowDataPacket } from "mysql2";
import type { PoolConnection } from "mysql2/promise";
import { pool } from "../../db.ts";

export type NewUser = {
  email: string;
  passwordHash: string;
  name: string;
  nickname: string;
  phone: string;
  birthDate: string;
  role: "USER" | "ADMIN";
  pointBalance: number;
};

export async function insertUser(conn: PoolConnection, user: NewUser): Promise<number> {
  const [result] = await conn.execute<ResultSetHeader>(
    `INSERT INTO users (email, password_hash, name, nickname, phone, birth_date, role, point_balance)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      user.email,
      user.passwordHash,
      user.name,
      user.nickname,
      user.phone,
      user.birthDate,
      user.role,
      user.pointBalance,
    ],
  );
  return result.insertId;
}

export async function insertAgreement(
  conn: PoolConnection,
  userId: number,
  type: string,
  version: string,
): Promise<void> {
  await conn.execute("INSERT INTO user_agreements (user_id, type, version) VALUES (?, ?, ?)", [
    userId,
    type,
    version,
  ]);
}

export async function insertSignupPoint(conn: PoolConnection, userId: number, amount: number): Promise<void> {
  await conn.execute("INSERT INTO point_histories (user_id, amount, reason) VALUES (?, ?, 'SIGNUP')", [
    userId,
    amount,
  ]);
}

export type Profile = {
  id: number;
  nickname: string;
  role: "USER" | "ADMIN";
  email: string;
  name: string;
  birthDate: string | null;
  phone: string | null;
  pointBalance: number;
};

export async function findProfile(userId: number): Promise<Profile | null> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT id, nickname, role, email, name, DATE_FORMAT(birth_date, '%Y-%m-%d') AS birthDate,
            phone, point_balance AS pointBalance
       FROM users WHERE id = ? AND status = 'ACTIVE'`,
    [userId],
  );
  return (rows[0] as Profile | undefined) ?? null;
}

export async function findPasswordHash(userId: number): Promise<string | null> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    "SELECT password_hash AS passwordHash FROM users WHERE id = ? AND status = 'ACTIVE'",
    [userId],
  );
  return rows[0]?.passwordHash ?? null;
}

// 확인한 비밀번호가 그대로일 때만 바꾼다. 그사이 바뀌었으면 false.
export async function replacePassword(userId: number, currentHash: string, newHash: string): Promise<boolean> {
  const [result] = await pool.execute<ResultSetHeader>(
    `UPDATE users SET password_hash = ?, login_fail_count = 0
      WHERE id = ? AND password_hash = ? AND status = 'ACTIVE'`,
    [newHash, userId, currentHash],
  );
  return result.affectedRows === 1;
}

export async function updatePhone(conn: PoolConnection, userId: number, phone: string): Promise<boolean> {
  const [result] = await conn.execute<ResultSetHeader>(
    "UPDATE users SET phone = ? WHERE id = ? AND status = 'ACTIVE'",
    [phone, userId],
  );
  return result.affectedRows === 1;
}

// 이미 있는 값 때문에 저장하지 못했으면 그 컬럼 이름을 돌려준다.
export function duplicatedUserColumn(error: unknown): "email" | "phone" | "nickname" | null {
  const { code, sqlMessage } = (error ?? {}) as { code?: string; sqlMessage?: string };
  if (code !== "ER_DUP_ENTRY") return null;
  const column = sqlMessage?.match(/for key 'users\.(email|phone|nickname)'$/)?.[1];
  return (column as "email" | "phone" | "nickname" | undefined) ?? null;
}

// 같은 회원의 요청이 한 번에 하나씩 처리되도록 회원을 잠근다.
export async function lockUser(conn: PoolConnection, userId: number): Promise<void> {
  await conn.execute("SELECT id FROM users WHERE id = ? FOR UPDATE", [userId]);
}

export async function isActiveUser(conn: PoolConnection, userId: number): Promise<boolean> {
  const [rows] = await conn.execute<RowDataPacket[]>("SELECT 1 FROM users WHERE id = ? AND status = 'ACTIVE'", [userId]);
  return rows.length > 0;
}
