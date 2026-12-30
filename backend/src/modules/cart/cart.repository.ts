import type { ResultSetHeader, RowDataPacket } from "mysql2";
import type { PoolConnection } from "mysql2/promise";
import { pool } from "../../db.ts";

type ProductStatus = "ON_SALE" | "SOLD_OUT" | "HELD" | "SOLD" | "STOPPED" | "HIDDEN" | "DELETED";
export type ProductState = {
  type: "NEW" | "BUYBACK" | "MEMBER";
  status: ProductStatus;
  stock: number | null;
  heldBy: number | null;
};
export type Product = ProductState & { price: number; sellerId: number | null };
export type CartRow = Product & {
  productId: number;
  quantity: number;
  priceWhenAdded: number;
  grade: "BEST" | "GOOD" | "FAIR" | null;
  shippingFee: number | null;
  sellerNickname: string | null;
  bundleDiscount: number | null; // 판매 회원이 정한 묶음 할인 금액. 할인이 없으면 null
  bookId: number;
  title: string;
  coverUrl: string | null;
};

const PRODUCT_COLUMNS = "p.type, p.status, p.stock, p.held_by AS heldBy, p.price, p.seller_id AS sellerId";
// 장바구니와 구매 화면에 상품 한 줄을 보여줄 때 쓴다.
export const PRODUCT_DETAIL_COLUMNS = `${PRODUCT_COLUMNS}, p.id AS productId, p.grade, p.shipping_fee AS shippingFee,
  IF(u.status = 'WITHDRAWN', '탈퇴한 회원', u.nickname) AS sellerNickname, u.bundle_discount AS bundleDiscount,
  b.id AS bookId, b.title, b.cover_url AS coverUrl`;
export const PRODUCT_DETAIL_TABLES =
  "products p JOIN books b ON b.id = p.book_id LEFT JOIN users u ON u.id = p.seller_id";

export async function findCart(userId: number): Promise<CartRow[]> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT ${PRODUCT_DETAIL_COLUMNS}, c.quantity, c.price_when_added AS priceWhenAdded
       FROM ${PRODUCT_DETAIL_TABLES} JOIN cart_items c ON c.product_id = p.id
      WHERE c.user_id = ? ORDER BY c.created_at DESC, c.product_id DESC`,
    [userId],
  );
  return rows as CartRow[];
}

export async function findProduct(conn: PoolConnection, productId: number): Promise<Product | null> {
  const [rows] = await conn.execute<RowDataPacket[]>(`SELECT ${PRODUCT_COLUMNS} FROM products p WHERE p.id = ?`, [
    productId,
  ]);
  return (rows[0] as Product | undefined) ?? null;
}

// 담기지 않은 상품이면 null
export async function findQuantity(conn: PoolConnection, userId: number, productId: number): Promise<number | null> {
  const [rows] = await conn.execute<RowDataPacket[]>(
    "SELECT quantity FROM cart_items WHERE user_id = ? AND product_id = ?",
    [userId, productId],
  );
  return rows[0]?.quantity ?? null;
}

export async function insertCartItem(
  conn: PoolConnection,
  item: { userId: number; productId: number; quantity: number; price: number },
): Promise<void> {
  await conn.execute("INSERT INTO cart_items (user_id, product_id, quantity, price_when_added) VALUES (?, ?, ?, ?)", [
    item.userId,
    item.productId,
    item.quantity,
    item.price,
  ]);
}

// price를 주면 담을 때 가격도 지금 가격으로 바꾼다.
export async function updateQuantity(
  conn: PoolConnection,
  item: { userId: number; productId: number; quantity: number; price?: number },
): Promise<void> {
  await conn.execute<ResultSetHeader>(
    `UPDATE cart_items SET quantity = ?, price_when_added = COALESCE(?, price_when_added)
      WHERE user_id = ? AND product_id = ?`,
    [item.quantity, item.price ?? null, item.userId, item.productId],
  );
}

export async function deleteCartItem(userId: number, productId: number): Promise<void> {
  await pool.execute("DELETE FROM cart_items WHERE user_id = ? AND product_id = ?", [userId, productId]);
}
