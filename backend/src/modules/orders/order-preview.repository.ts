import type { RowDataPacket } from "mysql2";
import type { PoolConnection } from "mysql2/promise";
import { pool } from "../../db.ts";
import { type CartRow, PRODUCT_DETAIL_COLUMNS, PRODUCT_DETAIL_TABLES } from "../cart/cart.repository.ts";

// offered: 수락된 가격 제안으로 사는 상품인지. 그러면 price가 제안한 가격이다.
export type OrderProduct = Omit<CartRow, "quantity" | "priceWhenAdded"> & { offered: boolean };

export async function findOrderProducts(
  productIds: number[],
  conn: Pick<PoolConnection, "query"> = pool,
): Promise<Omit<OrderProduct, "offered">[]> {
  const [rows] = await conn.query<RowDataPacket[]>(
    `SELECT ${PRODUCT_DETAIL_COLUMNS} FROM ${PRODUCT_DETAIL_TABLES} WHERE p.id IN (?)`,
    [productIds],
  );
  return rows as Omit<OrderProduct, "offered">[];
}
