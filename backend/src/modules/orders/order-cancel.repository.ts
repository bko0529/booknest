import type { ResultSetHeader, RowDataPacket } from "mysql2";
import type { PoolConnection } from "mysql2/promise";
import { pool } from "../../db.ts";
import type { ProductState } from "../cart/cart.repository.ts";

export type DeliveryStatus = "READY" | "PREPARING" | "SHIPPED" | "SHIPPING" | "DELIVERED" | "CANCELED";
export type CancelTarget = {
  orderId: number;
  deliveryId: number;
  payAmount: number;
  paymentKey: string | null;
  sellerId: number | null;
  deliveryStatus: DeliveryStatus;
  shippingFee: number;
};
export type OrderItemState = {
  id: number;
  deliveryId: number;
  productId: number;
  type: ProductState["type"];
  title: string;
  price: number;
  quantity: number;
  pointUsed: number;
  status: string;
  refundAmount: number | null;
};

async function changed(conn: PoolConnection, sql: string, values: (string | number)[]): Promise<boolean> {
  const [result] = await conn.execute<ResultSetHeader>(sql, values);
  return result.affectedRows === 1;
}

// 내가 결제한 주문의 상품이 아니면 null. 취소할 때는 배송을 잠가서 발송 처리와 겹치지 않게 한다.
export async function findCancelTarget(
  userId: number,
  itemId: number,
  conn?: PoolConnection,
): Promise<CancelTarget | null> {
  const [rows] = await (conn ?? pool).execute<RowDataPacket[]>(
    `SELECT o.id AS orderId, d.id AS deliveryId, o.pay_amount AS payAmount, o.payment_key AS paymentKey,
            d.seller_id AS sellerId, d.status AS deliveryStatus, d.shipping_fee AS shippingFee
       FROM order_items oi JOIN orders o ON o.id = oi.order_id JOIN deliveries d ON d.id = oi.delivery_id
      WHERE oi.id = ? AND o.user_id = ? AND o.status = 'PAID'${conn ? " FOR UPDATE OF d" : ""}`,
    [itemId, userId],
  );
  return (rows[0] as CancelTarget | undefined) ?? null;
}

export async function findItemStates(orderId: number, conn?: PoolConnection): Promise<OrderItemState[]> {
  const [rows] = await (conn ?? pool).execute<RowDataPacket[]>(
    `SELECT oi.id, oi.delivery_id AS deliveryId, oi.product_id AS productId, p.type, b.title, oi.unit_price AS price,
            oi.quantity, oi.point_used AS pointUsed, oi.status, oi.refund_amount AS refundAmount
       FROM order_items oi JOIN products p ON p.id = oi.product_id JOIN books b ON b.id = p.book_id
      WHERE oi.order_id = ? ORDER BY oi.id`,
    [orderId],
  );
  return rows as OrderItemState[];
}

export const markItemCanceled = (conn: PoolConnection, id: number, refundAmount: number, refundPoint: number) =>
  changed(
    conn,
    `UPDATE order_items SET status = 'CANCELED', refund_amount = ?, refund_point = ?
      WHERE id = ? AND status = 'ORDERED'`,
    [refundAmount, refundPoint, id],
  );

export const undoItemCancel = (conn: PoolConnection, id: number) =>
  changed(
    conn,
    `UPDATE order_items SET status = 'ORDERED', refund_amount = NULL, refund_point = NULL
      WHERE id = ? AND status = 'CANCELED'`,
    [id],
  );

// 배송의 상태와 배송비가 from과 같을 때만 to로 바꾼다.
export type DeliveryState = { status: DeliveryStatus; shippingFee: number };
export const changeDelivery = (conn: PoolConnection, id: number, from: DeliveryState, to: DeliveryState) =>
  changed(conn, "UPDATE deliveries SET status = ?, shipping_fee = ? WHERE id = ? AND status = ? AND shipping_fee = ?", [
    to.status,
    to.shippingFee,
    id,
    from.status,
    from.shippingFee,
  ]);

// 판매 완료된 중고 상품을 다시 판다.
export const resellProduct = (conn: PoolConnection, productId: number) =>
  changed(conn, "UPDATE products SET status = 'ON_SALE' WHERE id = ? AND type <> 'NEW' AND status = 'SOLD'", [productId]);
