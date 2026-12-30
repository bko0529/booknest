import type { PoolConnection } from "mysql2/promise";
import { changed } from "./order-refund.repository.ts";

export const markItemCanceled = (conn: PoolConnection, id: number, refundAmount: number, refundPoint: number) =>
  changed(
    conn,
    `UPDATE order_items SET status = 'CANCELED', refund_amount = ?, refund_point = ?
      WHERE id = ? AND status = 'ORDERED'`,
    [refundAmount, refundPoint, id],
  );

export async function updateItemDiscount(conn: PoolConnection, id: number, discount: number): Promise<void> {
  await conn.execute("UPDATE order_items SET discount_amount = ? WHERE id = ?", [discount, id]);
}

export const undoItemCancel = (conn: PoolConnection, id: number) =>
  changed(
    conn,
    `UPDATE order_items SET status = 'ORDERED', refund_amount = NULL, refund_point = NULL
      WHERE id = ? AND status = 'CANCELED'`,
    [id],
  );
