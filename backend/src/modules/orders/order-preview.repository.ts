import type { RowDataPacket } from "mysql2";
import { pool } from "../../db.ts";
import { type CartRow, PRODUCT_DETAIL_COLUMNS, PRODUCT_DETAIL_TABLES } from "../cart/cart.repository.ts";

export type OrderProduct = Omit<CartRow, "quantity" | "priceWhenAdded">;

export async function findOrderProducts(productIds: number[]): Promise<OrderProduct[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT ${PRODUCT_DETAIL_COLUMNS} FROM ${PRODUCT_DETAIL_TABLES} WHERE p.id IN (?)`,
    [productIds],
  );
  return rows as OrderProduct[];
}
