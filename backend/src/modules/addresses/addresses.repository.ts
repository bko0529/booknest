import type { ResultSetHeader, RowDataPacket } from "mysql2";
import type { PoolConnection } from "mysql2/promise";
import { pool } from "../../db.ts";

export type AddressInput = {
  recipient: string;
  phone: string;
  zipcode: string;
  address: string;
  addressDetail: string;
  isDefault: boolean;
};
export type Address = AddressInput & { id: number };

// 기본 배송지를 맨 앞에, 나머지는 최근 등록한 순서로 보여준다.
export async function findAddresses(userId: number): Promise<Address[]> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT id, recipient, phone, zipcode, address, address_detail AS addressDetail, is_default AS isDefault
       FROM addresses WHERE user_id = ? ORDER BY is_default DESC, id DESC`,
    [userId],
  );
  return rows.map((row) => ({ ...row, isDefault: Boolean(row.isDefault) }) as Address);
}

export async function countAddresses(conn: PoolConnection, userId: number): Promise<number> {
  const [rows] = await conn.execute<RowDataPacket[]>("SELECT COUNT(*) AS count FROM addresses WHERE user_id = ?", [
    userId,
  ]);
  return rows[0]!.count;
}

export async function clearDefault(conn: PoolConnection, userId: number): Promise<void> {
  await conn.execute("UPDATE addresses SET is_default = FALSE WHERE user_id = ? AND is_default", [userId]);
}

export async function insertAddress(conn: PoolConnection, userId: number, input: AddressInput): Promise<number> {
  const [result] = await conn.execute<ResultSetHeader>(
    `INSERT INTO addresses (user_id, recipient, phone, zipcode, address, address_detail, is_default)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [userId, input.recipient, input.phone, input.zipcode, input.address, input.addressDetail, input.isDefault],
  );
  return result.insertId;
}

// 내 배송지가 아니거나 없으면 false
export async function updateAddress(
  conn: PoolConnection,
  userId: number,
  id: number,
  input: AddressInput,
): Promise<boolean> {
  const [result] = await conn.execute<ResultSetHeader>(
    `UPDATE addresses SET recipient = ?, phone = ?, zipcode = ?, address = ?, address_detail = ?, is_default = ?
      WHERE id = ? AND user_id = ?`,
    [input.recipient, input.phone, input.zipcode, input.address, input.addressDetail, input.isDefault, id, userId],
  );
  return result.affectedRows === 1;
}

export async function deleteAddress(userId: number, id: number): Promise<void> {
  await pool.execute("DELETE FROM addresses WHERE id = ? AND user_id = ?", [id, userId]);
}
