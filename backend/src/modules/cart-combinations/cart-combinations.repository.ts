import type { RowDataPacket } from "mysql2";
import type { PoolConnection } from "mysql2/promise";
import { pool } from "../../db.ts";
import { PRODUCT_DETAIL_COLUMNS, PRODUCT_DETAIL_TABLES } from "../cart/cart.repository.ts";
import type { OrderProduct } from "../orders/order-preview.repository.ts";
import { GRADES, type PRODUCT_TYPES } from "../books/search-books.repository.ts";

export type Conditions = { types: (typeof PRODUCT_TYPES)[number][]; minGrade: (typeof GRADES)[number] };
type Product = Omit<OrderProduct, "offered">;

// 고른 도서를 조건에 맞게 파는 상품. 내가 파는 상품은 뺀다. 지금 살 수 있는지는 서비스에서 한 번 더 확인한다.
export async function findOffers(userId: number, bookIds: number[], { types, minGrade }: Conditions): Promise<Product[]> {
  const grades = GRADES.slice(0, GRADES.indexOf(minGrade) + 1);
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT ${PRODUCT_DETAIL_COLUMNS} FROM ${PRODUCT_DETAIL_TABLES}
      WHERE p.book_id IN (?) AND p.type IN (?) AND (p.type = 'NEW' OR p.grade IN (?))
        AND (p.status IN ('ON_SALE', 'SOLD_OUT') OR (p.status = 'HELD' AND p.held_by = ?))
        AND (p.seller_id IS NULL OR p.seller_id <> ?)
      ORDER BY p.id`,
    [bookIds, types, grades, userId, userId],
  );
  return rows as Product[];
}

export type CartBook = { productId: number; bookId: number; quantity: number };

export async function findCartBooks(conn: PoolConnection, userId: number): Promise<CartBook[]> {
  const [rows] = await conn.execute<RowDataPacket[]>(
    `SELECT c.product_id AS productId, p.book_id AS bookId, c.quantity
       FROM cart_items c JOIN products p ON p.id = c.product_id WHERE c.user_id = ? FOR UPDATE`,
    [userId],
  );
  return rows as CartBook[];
}

export async function deleteCartItems(conn: PoolConnection, userId: number, productIds: number[]): Promise<void> {
  if (productIds.length === 0) return;
  await conn.query("DELETE FROM cart_items WHERE user_id = ? AND product_id IN (?)", [userId, productIds]);
}
