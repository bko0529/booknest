import type { RowDataPacket } from "mysql2";
import { pool } from "../../db.ts";
import type { CartRow } from "../cart/cart.repository.ts";
import { OVERDUE, WITHIN_RETURN_PERIOD } from "./order-refund.repository.ts";

export type OrderSummary = { id: number; orderNo: string; orderedAt: Date; payAmount: number };
export type OrderInfo = OrderSummary & {
  itemsAmount: number;
  discountAmount: number;
  shippingFee: number;
  pointUsed: number;
  paymentMethod: string;
  recipient: string;
  phone: string;
  zipcode: string;
  address: string;
  deliveryMessage: string | null;
};
export type OrderedItem = Pick<CartRow, "productId" | "bookId" | "title" | "coverUrl" | "type" | "grade" | "quantity"> & {
  id: number;
  orderId: number;
  price: number;
  status: string;
  sellerId: number | null;
  sellerNickname: string | null;
  shippingFee: number;
  discountAmount: number; // 이 배송에 지금 적용된 묶음 할인
  carrier: string | null;
  trackingNo: string | null;
  refundAmount: number | null;
  refundPoint: number | null;
  pointUsed: number;
  canReturn: 0 | 1;
  canConfirm: 0 | 1;
  canDispute: 0 | 1;
  disputeId: number | null;
  returnStatus: string | null; // 마지막 반품 요청의 처리 상태
  rejectReason: string | null;
  sellerRating: number | null; // 이 상품에 저장한 판매자 평점
  ownerNote: string | null; // 전 주인의 한 줄 (회원 중고)
};

const SUMMARY_COLUMNS = "id, order_no AS orderNo, created_at AS orderedAt, pay_amount AS payAmount";

// 결제한 주문을 최근 순서로 보여준다. 결제하지 않은 주문은 내역에 넣지 않는다.
export async function findOrders(
  userId: number,
  page: number,
  pageSize: number,
): Promise<{ orders: OrderSummary[]; total: number }> {
  const where = "user_id = ? AND status = 'PAID'";
  const [counts] = await pool.execute<RowDataPacket[]>(`SELECT COUNT(*) AS total FROM orders WHERE ${where}`, [userId]);
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT ${SUMMARY_COLUMNS} FROM orders WHERE ${where} ORDER BY id DESC LIMIT ? OFFSET ?`,
    [userId, pageSize, (page - 1) * pageSize],
  );
  return { orders: rows as OrderSummary[], total: counts[0]!.total };
}

// 내 주문이 아니거나 결제한 주문이 아니면 null
export async function findOrderInfo(userId: number, id: number): Promise<OrderInfo | null> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT ${SUMMARY_COLUMNS}, items_amount AS itemsAmount, discount_amount AS discountAmount,
            shipping_amount AS shippingFee, point_used AS pointUsed,
            payment_method AS paymentMethod, recipient, recipient_phone AS phone, zipcode, address,
            delivery_message AS deliveryMessage
       FROM orders WHERE id = ? AND user_id = ? AND status = 'PAID'`,
    [id, userId],
  );
  return (rows[0] as OrderInfo | undefined) ?? null;
}

// 취소, 반품, 구매확정은 상품마다 다르고, 그 전에는 배송 상태를 따른다. 가격은 주문 당시 가격이다.
export async function findOrderedItems(orderIds: number[]): Promise<OrderedItem[]> {
  if (orderIds.length === 0) return [];
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT oi.id, oi.order_id AS orderId, oi.product_id AS productId, oi.quantity, oi.unit_price AS price,
            IF(oi.status = 'ORDERED', d.status, oi.status) AS status,
            d.seller_id AS sellerId, IF(u.status = 'WITHDRAWN', '탈퇴한 회원', u.nickname) AS sellerNickname,
            d.shipping_fee AS shippingFee, d.discount_amount AS discountAmount, d.carrier, d.tracking_no AS trackingNo,
            oi.refund_amount AS refundAmount, oi.refund_point AS refundPoint,
            oi.status = 'ORDERED' AND d.seller_id IS NULL AND ${WITHIN_RETURN_PERIOD} AS canReturn,
            oi.point_used AS pointUsed, oi.status = 'ORDERED' AND d.status = 'DELIVERED' AS canConfirm,
            oi.status = 'ORDERED' AND d.seller_id IS NOT NULL AND (${WITHIN_RETURN_PERIOD} OR ${OVERDUE}) AS canDispute,
            dp.id AS disputeId,
            r.status AS returnStatus, r.reject_reason AS rejectReason, oi.seller_rating AS sellerRating,
            p.type, p.grade, p.owner_note AS ownerNote, b.id AS bookId, b.title, b.cover_url AS coverUrl
       FROM order_items oi JOIN deliveries d ON d.id = oi.delivery_id
       JOIN products p ON p.id = oi.product_id JOIN books b ON b.id = p.book_id
       LEFT JOIN users u ON u.id = d.seller_id
       LEFT JOIN disputes dp ON dp.order_item_id = oi.id
       LEFT JOIN return_requests r ON r.id = (SELECT MAX(id) FROM return_requests WHERE order_item_id = oi.id)
      WHERE oi.order_id IN (?) ORDER BY oi.id`,
    [orderIds],
  );
  return rows as OrderedItem[];
}
