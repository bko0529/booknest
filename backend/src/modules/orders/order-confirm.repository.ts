import type { RowDataPacket } from "mysql2";
import type { PoolConnection } from "mysql2/promise";
import { pool } from "../../db.ts";
import { changed, WITHIN_RETURN_PERIOD } from "./order-refund.repository.ts";

// 배송이 끝났고, 취소, 반품, 분쟁 중이 아닌 상품만 확정한다.
export const markConfirmed = (conn: PoolConnection, itemId: number) =>
  changed(
    conn,
    `UPDATE order_items oi JOIN deliveries d ON d.id = oi.delivery_id
        SET oi.status = 'CONFIRMED', oi.confirmed_at = NOW()
      WHERE oi.id = ? AND oi.status = 'ORDERED' AND d.status = 'DELIVERED'`,
    [itemId],
  );

// 배송완료 후 7일이 지나 반품을 요청할 수 없는 상품. 처리 중인 반품이나 분쟁이 있으면 ORDERED가 아니다.
export async function findItemsToConfirm(): Promise<{ id: number; userId: number }[]> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT oi.id, o.user_id AS userId
       FROM order_items oi JOIN deliveries d ON d.id = oi.delivery_id JOIN orders o ON o.id = oi.order_id
      WHERE o.status = 'PAID' AND oi.status = 'ORDERED' AND d.status = 'DELIVERED' AND NOT ${WITHIN_RETURN_PERIOD}
      ORDER BY oi.id`,
  );
  return rows as { id: number; userId: number }[];
}
