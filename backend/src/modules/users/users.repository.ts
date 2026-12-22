import type { ResultSetHeader } from "mysql2";
import type { PoolConnection } from "mysql2/promise";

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

// 이미 있는 값 때문에 저장하지 못했으면 그 컬럼 이름을 돌려준다.
export function duplicatedUserColumn(error: unknown): "email" | "phone" | "nickname" | null {
  const { code, sqlMessage } = (error ?? {}) as { code?: string; sqlMessage?: string };
  if (code !== "ER_DUP_ENTRY") return null;
  const column = sqlMessage?.match(/for key 'users\.(email|phone|nickname)'$/)?.[1];
  return (column as "email" | "phone" | "nickname" | undefined) ?? null;
}
