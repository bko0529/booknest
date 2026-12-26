import type { RowDataPacket } from "mysql2";
import type { PoolConnection } from "mysql2/promise";
import { changed } from "./order-refund.repository.ts";

export type RatableItem = { id: number; status: string; sellerRating: number | null };

// 결제한 내 주문에서 이 판매자에게 산 상품
export async function findItemsOfSeller(
  conn: PoolConnection,
  { userId, orderId, sellerId }: { userId: number; orderId: number; sellerId: number },
): Promise<RatableItem[]> {
  const [rows] = await conn.execute<RowDataPacket[]>(
    `SELECT oi.id, oi.status, oi.seller_rating AS sellerRating
       FROM order_items oi JOIN orders o ON o.id = oi.order_id JOIN products p ON p.id = oi.product_id
      WHERE o.id = ? AND o.user_id = ? AND o.status = 'PAID' AND p.seller_id = ? ORDER BY oi.id`,
    [orderId, userId, sellerId],
  );
  return rows as RatableItem[];
}

export const saveSellerRating = (conn: PoolConnection, itemId: number, rating: number) =>
  changed(
    conn,
    "UPDATE order_items SET seller_rating = ? WHERE id = ? AND status = 'CONFIRMED' AND seller_rating IS NULL",
    [rating, itemId],
  );
