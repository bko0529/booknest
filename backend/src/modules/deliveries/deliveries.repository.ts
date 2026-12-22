import type { ResultSetHeader, RowDataPacket } from "mysql2";
import type { PoolConnection } from "mysql2/promise";
import { pool } from "../../db.ts";
import type { Tracking } from "../../external/courier.ts";

export type WaitingDelivery = {
  id: number;
  status: "READY" | "PREPARING";
  orderNo: string;
  orderedAt: Date;
  recipient: string;
  phone: string;
  zipcode: string;
  address: string;
  deliveryMessage: string | null;
};
export type DeliveryItem = {
  id: number;
  deliveryId: number;
  title: string;
  type: "NEW" | "BUYBACK";
  grade: string | null;
  quantity: number;
};

// 북네스트가 보내는 배송. 회원 중고는 판매 회원이 직접 보낸다.
const OURS = "FROM deliveries d JOIN orders o ON o.id = d.order_id WHERE d.seller_id IS NULL AND o.status = 'PAID'";

// 먼저 주문한 것부터 보내도록 오래된 순서로 보여준다.
export async function findWaiting(
  page: number,
  pageSize: number,
): Promise<{ deliveries: WaitingDelivery[]; total: number }> {
  const waiting = `${OURS} AND d.status IN ('READY', 'PREPARING')`;
  const [counts] = await pool.execute<RowDataPacket[]>(`SELECT COUNT(*) AS total ${waiting}`);
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT d.id, d.status, o.order_no AS orderNo, o.created_at AS orderedAt, o.recipient,
            o.recipient_phone AS phone, o.zipcode, o.address, o.delivery_message AS deliveryMessage
       ${waiting} ORDER BY d.id LIMIT ? OFFSET ?`,
    [pageSize, (page - 1) * pageSize],
  );
  return { deliveries: rows as WaitingDelivery[], total: counts[0]!.total };
}

// 취소한 상품은 보내지 않도록 뺀다.
export async function findItemsToShip(deliveryIds: number[]): Promise<DeliveryItem[]> {
  if (deliveryIds.length === 0) return [];
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT oi.id, oi.delivery_id AS deliveryId, oi.quantity, p.type, p.grade, b.title
       FROM order_items oi JOIN products p ON p.id = oi.product_id JOIN books b ON b.id = p.book_id
      WHERE oi.delivery_id IN (?) AND oi.status = 'ORDERED' ORDER BY oi.id`,
    [deliveryIds],
  );
  return rows as DeliveryItem[];
}

export type DeliveryOrder = { orderId: number; orderNo: string; userId: number };

export async function findOurDelivery(id: number): Promise<DeliveryOrder | null> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT o.id AS orderId, o.order_no AS orderNo, o.user_id AS userId ${OURS} AND d.id = ?`,
    [id],
  );
  return (rows[0] as DeliveryOrder | undefined) ?? null;
}

export async function markPreparing(id: number): Promise<boolean> {
  const [result] = await pool.execute<ResultSetHeader>(
    "UPDATE deliveries SET status = 'PREPARING' WHERE id = ? AND seller_id IS NULL AND status = 'READY'",
    [id],
  );
  return result.affectedRows === 1;
}

// 배송을 잠그고 지금 보낼 상품을 읽는다. 구매 취소와 동시에 처리되지 않는다.
export async function lockItemIds(conn: PoolConnection, id: number): Promise<number[]> {
  await conn.execute("SELECT id FROM deliveries WHERE id = ? FOR UPDATE", [id]);
  const [rows] = await conn.execute<RowDataPacket[]>(
    "SELECT id FROM order_items WHERE delivery_id = ? AND status = 'ORDERED'",
    [id],
  );
  return rows.map((row) => row.id);
}

export async function markShipped(
  conn: PoolConnection,
  id: number,
  { carrier, trackingNo }: Tracking,
): Promise<boolean> {
  const [result] = await conn.execute<ResultSetHeader>(
    `UPDATE deliveries SET status = 'SHIPPED', carrier = ?, tracking_no = ?, shipped_at = NOW()
      WHERE id = ? AND seller_id IS NULL AND status IN ('READY', 'PREPARING')`,
    [carrier, trackingNo, id],
  );
  return result.affectedRows === 1;
}

// 보냈지만 아직 도착하지 않은 배송. 회원 중고도 들어간다.
export async function findOnTheWay(): Promise<(Tracking & { id: number })[]> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT id, carrier, tracking_no AS trackingNo FROM deliveries
      WHERE status IN ('SHIPPED', 'SHIPPING') AND carrier IS NOT NULL AND tracking_no IS NOT NULL ORDER BY id`,
  );
  return rows as (Tracking & { id: number })[];
}

export async function markShipping(id: number): Promise<void> {
  await pool.execute("UPDATE deliveries SET status = 'SHIPPING' WHERE id = ? AND status = 'SHIPPED'", [id]);
}

export async function markDelivered(id: number): Promise<void> {
  await pool.execute(
    "UPDATE deliveries SET status = 'DELIVERED', delivered_at = NOW() WHERE id = ? AND status IN ('SHIPPED', 'SHIPPING')",
    [id],
  );
}
