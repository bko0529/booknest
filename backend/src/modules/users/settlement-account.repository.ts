import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { pool } from "../../db.ts";

export type SettlementAccount = { bankName: string; accountNumber: string; accountHolder: string };

export async function findSettlementAccount(userId: number): Promise<SettlementAccount | null> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT bank_name AS bankName, account_number AS accountNumber, account_holder AS accountHolder
       FROM users WHERE id = ? AND status = 'ACTIVE' AND account_number IS NOT NULL`,
    [userId],
  );
  return (rows[0] as SettlementAccount | undefined) ?? null;
}

export async function updateSettlementAccount(userId: number, account: SettlementAccount): Promise<boolean> {
  const [result] = await pool.execute<ResultSetHeader>(
    `UPDATE users SET bank_name = ?, account_number = ?, account_holder = ?
      WHERE id = ? AND status = 'ACTIVE'`,
    [account.bankName, account.accountNumber, account.accountHolder, userId],
  );
  return result.affectedRows === 1;
}
