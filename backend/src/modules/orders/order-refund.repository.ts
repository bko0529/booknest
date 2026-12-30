import type { ResultSetHeader, RowDataPacket } from "mysql2";
import type { PoolConnection } from "mysql2/promise";
import { pool } from "../../db.ts";
import type { ProductState } from "../cart/cart.repository.ts";
import type { Refund, ReturnReason } from "./refund.ts";

// 배송완료일로부터 7일 이내 (FR-PO-04). deliveries를 d로 부르는 SQL에 넣는다.
export const WITHIN_RETURN_PERIOD =
  "IFNULL(d.status = 'DELIVERED' AND d.delivered_at >= NOW() - INTERVAL 7 DAY, 0)";

// 발송하고 14일이 지나도 도착하지 않은 배송 (FR-MK-08)
export const OVERDUE =
  "IFNULL(d.status IN ('SHIPPED', 'SHIPPING') AND d.shipped_at <= NOW() - INTERVAL 14 DAY, 0)";

export type DeliveryStatus = "READY" | "PREPARING" | "SHIPPED" | "SHIPPING" | "DELIVERED" | "CANCELED";
export type RefundTarget = {
  orderId: number;
  deliveryId: number;
  payAmount: number;
  paymentKey: string | null;
  sellerId: number | null;
  deliveryStatus: DeliveryStatus;
  shippingFee: number;
  discount: number; // 이 배송에 지금 적용된 묶음 할인
  returnable: 0 | 1; // 배송완료일로부터 7일이 지나지 않았으면 1
  overdue: 0 | 1; // 발송하고 14일이 지나도 도착하지 않았으면 1
};
export type OrderItemState = {
  id: number;
  deliveryId: number;
  productId: number;
  type: ProductState["type"];
  title: string;
  price: number;
  quantity: number;
  discount: number;
  pointUsed: number;
  status: string;
  refundAmount: number | null;
  returnReason: ReturnReason | null; // 반품을 마친 상품에만 있다
};

export async function changed(conn: PoolConnection, sql: string, values: (string | number)[]): Promise<boolean> {
  const [result] = await conn.execute<ResultSetHeader>(sql, values);
  return result.affectedRows === 1;
}

// 내가 결제한 주문의 상품이 아니면 null. 취소하거나 반품할 때는 배송을 잠가서 발송 처리나 다른 상품의 환불과 겹치지 않게 한다.
export async function findRefundTarget(
  userId: number,
  itemId: number,
  conn?: PoolConnection,
): Promise<RefundTarget | null> {
  const [rows] = await (conn ?? pool).execute<RowDataPacket[]>(
    `SELECT o.id AS orderId, d.id AS deliveryId, o.pay_amount AS payAmount, o.payment_key AS paymentKey,
            d.seller_id AS sellerId, d.status AS deliveryStatus, d.shipping_fee AS shippingFee,
            d.discount_amount AS discount,
            ${WITHIN_RETURN_PERIOD} AS returnable, ${OVERDUE} AS overdue
       FROM order_items oi JOIN orders o ON o.id = oi.order_id JOIN deliveries d ON d.id = oi.delivery_id
      WHERE oi.id = ? AND o.user_id = ? AND o.status = 'PAID'${conn ? " FOR UPDATE OF d" : ""}`,
    [itemId, userId],
  );
  return (rows[0] as RefundTarget | undefined) ?? null;
}

export async function findItemStates(orderId: number, conn?: PoolConnection): Promise<OrderItemState[]> {
  const [rows] = await (conn ?? pool).execute<RowDataPacket[]>(
    `SELECT oi.id, oi.delivery_id AS deliveryId, oi.product_id AS productId, p.type, b.title, oi.unit_price AS price,
            oi.quantity, oi.discount_amount AS discount, oi.point_used AS pointUsed, oi.status, oi.refund_amount AS refundAmount,
            (SELECT r.reason FROM return_requests r WHERE r.order_item_id = oi.id AND r.status = 'COMPLETED' LIMIT 1) AS returnReason
       FROM order_items oi JOIN products p ON p.id = oi.product_id JOIN books b ON b.id = p.book_id
      WHERE oi.order_id = ? ORDER BY oi.id`,
    [orderId],
  );
  return rows as OrderItemState[];
}

// 배송의 상태, 배송비, 묶음 할인이 from과 같을 때만 to로 바꾼다.
export type DeliveryState = { status: DeliveryStatus; shippingFee: number; discount: number };
export const changeDelivery = (conn: PoolConnection, id: number, from: DeliveryState, to: DeliveryState) =>
  changed(
    conn,
    `UPDATE deliveries SET status = ?, shipping_fee = ?, discount_amount = ?
      WHERE id = ? AND status = ? AND shipping_fee = ? AND discount_amount = ?`,
    [to.status, to.shippingFee, to.discount, id, from.status, from.shippingFee, from.discount],
  );

export const deliveryState = ({ deliveryStatus, shippingFee, discount }: RefundTarget): DeliveryState => ({
  status: deliveryStatus,
  shippingFee,
  discount,
});

// 판매 완료된 중고 상품을 다시 판다.
export const resellProduct = (conn: PoolConnection, productId: number) =>
  changed(conn, "UPDATE products SET status = 'ON_SALE' WHERE id = ? AND type <> 'NEW' AND status = 'SOLD'", [productId]);

// 반품이나 분쟁을 처리하던 상품을 환불 완료로 바꾼다.
type BeforeRefunded = "RETURN_REQUESTED" | "DISPUTED";
export const markItemRefunded = (
  conn: PoolConnection,
  itemId: number,
  from: BeforeRefunded,
  { refundAmount, refundPoint }: Pick<Refund, "refundAmount" | "refundPoint">,
) =>
  changed(
    conn,
    "UPDATE order_items SET status = 'REFUNDED', refund_amount = ?, refund_point = ? WHERE id = ? AND status = ?",
    [refundAmount, refundPoint, itemId, from],
  );

export const undoItemRefund = (conn: PoolConnection, itemId: number, to: BeforeRefunded) =>
  changed(
    conn,
    "UPDATE order_items SET status = ?, refund_amount = NULL, refund_point = NULL WHERE id = ? AND status = 'REFUNDED'",
    [to, itemId],
  );
