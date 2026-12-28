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
  shipDeadline: Date | null; // 회원 중고에만 있다
};
export type DeliveryItem = {
  id: number;
  deliveryId: number;
  title: string;
  type: "NEW" | "BUYBACK" | "MEMBER";
  grade: string | null;
  quantity: number;
};

// 보내는 사람의 배송. 회원 중고는 판매 회원이 직접 보내고, sellerId가 null이면 북네스트가 보낸다.
const SENT_BY = "FROM deliveries d JOIN orders o ON o.id = d.order_id WHERE d.seller_id <=> ? AND o.status = 'PAID'";
// 회원 중고는 발송 기한이 지나면 자동으로 취소하므로 보낼 수 없다 (FR-MK-05).
const CAN_SHIP = "d.status IN ('READY', 'PREPARING') AND (d.seller_id IS NULL OR d.ship_deadline >= NOW())";

// 먼저 보내야 하는 것부터 보여준다. 북네스트 배송은 기한이 없으므로 주문한 순서이다.
export async function findWaiting(
  sellerId: number | null,
  page: number,
  pageSize: number,
): Promise<{ deliveries: WaitingDelivery[]; total: number }> {
  const waiting = `${SENT_BY} AND ${CAN_SHIP}`;
  const [counts] = await pool.execute<RowDataPacket[]>(`SELECT COUNT(*) AS total ${waiting}`, [sellerId]);
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT d.id, d.status, o.order_no AS orderNo, o.created_at AS orderedAt, o.recipient,
            o.recipient_phone AS phone, o.zipcode, o.address, o.delivery_message AS deliveryMessage,
            d.ship_deadline AS shipDeadline
       ${waiting} ORDER BY d.ship_deadline, d.id LIMIT ? OFFSET ?`,
    [sellerId, pageSize, (page - 1) * pageSize],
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

export async function findDelivery(sellerId: number | null, id: number): Promise<DeliveryOrder | null> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT o.id AS orderId, o.order_no AS orderNo, o.user_id AS userId ${SENT_BY} AND d.id = ?`,
    [sellerId, id],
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

// 회원 중고는 발송하면 바로 배송중이 된다 (FR-MK-04).
export async function markShipped(
  conn: PoolConnection,
  sellerId: number | null,
  id: number,
  { carrier, trackingNo }: Tracking,
): Promise<boolean> {
  const [result] = await conn.execute<ResultSetHeader>(
    `UPDATE deliveries d SET d.status = ?, d.carrier = ?, d.tracking_no = ?, d.shipped_at = NOW()
      WHERE d.id = ? AND d.seller_id <=> ? AND ${CAN_SHIP}`,
    [sellerId === null ? "SHIPPED" : "SHIPPING", carrier, trackingNo, id, sellerId],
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
