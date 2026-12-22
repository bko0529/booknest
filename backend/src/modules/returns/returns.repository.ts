import type { ResultSetHeader, RowDataPacket } from "mysql2";
import type { PoolConnection } from "mysql2/promise";
import { pool } from "../../db.ts";
import { changed } from "../orders/order-refund.repository.ts";
import type { ReturnReason } from "../orders/refund.ts";

export type ReturnStatus = "REQUESTED" | "APPROVED" | "REJECTED" | "COMPLETED";
export type NewReturn = { reason: ReturnReason; detail: string; imageUrls: string[] };

export const markReturnRequested = (conn: PoolConnection, itemId: number) =>
  changed(conn, "UPDATE order_items SET status = 'RETURN_REQUESTED' WHERE id = ? AND status = 'ORDERED'", [itemId]);

export async function insertReturn(
  conn: PoolConnection,
  itemId: number,
  { reason, detail, imageUrls }: NewReturn,
): Promise<number> {
  const [result] = await conn.execute<ResultSetHeader>(
    "INSERT INTO return_requests (order_item_id, reason, detail, image_urls) VALUES (?, ?, ?, ?)",
    [itemId, reason, detail, imageUrls.length > 0 ? JSON.stringify(imageUrls) : null],
  );
  return result.insertId;
}

// from 상태일 때만 to로 바꾼다. 여러 번 누르거나 다른 관리자가 먼저 처리했으면 false
export async function changeReturnStatus(
  id: number,
  from: ReturnStatus,
  to: ReturnStatus,
  conn?: PoolConnection,
): Promise<boolean> {
  const [result] = await (conn ?? pool).execute<ResultSetHeader>(
    "UPDATE return_requests SET status = ? WHERE id = ? AND status = ?",
    [to, id, from],
  );
  return result.affectedRows === 1;
}

export const markRejected = (conn: PoolConnection, id: number, rejectReason: string) =>
  changed(
    conn,
    "UPDATE return_requests SET status = 'REJECTED', reject_reason = ? WHERE id = ? AND status = 'REQUESTED'",
    [rejectReason, id],
  );

// 거절하면 배송완료 상태로 돌아간다.
export const undoReturnRequested = (conn: PoolConnection, itemId: number) =>
  changed(conn, "UPDATE order_items SET status = 'ORDERED' WHERE id = ? AND status = 'RETURN_REQUESTED'", [itemId]);

export const markItemRefunded = (conn: PoolConnection, itemId: number, refundAmount: number, refundPoint: number) =>
  changed(
    conn,
    `UPDATE order_items SET status = 'REFUNDED', refund_amount = ?, refund_point = ?
      WHERE id = ? AND status = 'RETURN_REQUESTED'`,
    [refundAmount, refundPoint, itemId],
  );

export const undoItemRefund = (conn: PoolConnection, itemId: number) =>
  changed(
    conn,
    `UPDATE order_items SET status = 'RETURN_REQUESTED', refund_amount = NULL, refund_point = NULL
      WHERE id = ? AND status = 'REFUNDED'`,
    [itemId],
  );

// 관리자의 주문 클레임 목록에 보여줄 주문, 회원, 상품, 결제 정보 (FR-MF-07)
export type Claim = {
  orderId: number;
  orderNo: string;
  orderedAt: Date;
  nickname: string;
  itemId: number;
  title: string;
  type: "NEW" | "BUYBACK" | "MEMBER";
  grade: string | null;
  price: number;
  quantity: number;
  payAmount: number;
  paymentMethod: string;
  refundAmount: number | null;
  refundPoint: number | null;
};
export type ReturnSummary = Claim & { id: number; reason: ReturnReason; status: ReturnStatus; requestedAt: Date };
export type ReturnRequest = ReturnSummary & {
  userId: number;
  detail: string;
  imageUrls: string[] | null;
  rejectReason: string | null;
  recipient: string;
  phone: string;
  zipcode: string;
  address: string;
};

const CLAIM_COLUMNS = `o.id AS orderId, o.order_no AS orderNo, o.created_at AS orderedAt,
  IF(u.status = 'WITHDRAWN', '탈퇴한 회원', u.nickname) AS nickname, oi.id AS itemId, b.title, p.type, p.grade,
  oi.unit_price AS price, oi.quantity, o.pay_amount AS payAmount, o.payment_method AS paymentMethod,
  oi.refund_amount AS refundAmount, oi.refund_point AS refundPoint`;
const RETURN_COLUMNS = `${CLAIM_COLUMNS}, r.id, r.reason, r.status, r.created_at AS requestedAt`;
const CLAIM_TABLES = `order_items oi JOIN orders o ON o.id = oi.order_id JOIN users u ON u.id = o.user_id
  JOIN products p ON p.id = oi.product_id JOIN books b ON b.id = p.book_id`;

// 취소한 시각은 저장하지 않으므로 최근에 주문한 것부터 보여준다.
export async function findCanceledItems(page: number, pageSize: number): Promise<{ items: Claim[]; total: number }> {
  const [counts] = await pool.execute<RowDataPacket[]>(
    "SELECT COUNT(*) AS total FROM order_items WHERE status = 'CANCELED'",
  );
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT ${CLAIM_COLUMNS} FROM ${CLAIM_TABLES} WHERE oi.status = 'CANCELED' ORDER BY oi.id DESC LIMIT ? OFFSET ?`,
    [pageSize, (page - 1) * pageSize],
  );
  return { items: rows as Claim[], total: counts[0]!.total };
}

// 처리할 요청을 오래된 것부터 먼저 보여주고, 끝난 요청은 최근 것부터 보여준다.
export async function findReturns(page: number, pageSize: number): Promise<{ requests: ReturnSummary[]; total: number }> {
  const open = "r.status IN ('REQUESTED', 'APPROVED')";
  const [counts] = await pool.execute<RowDataPacket[]>("SELECT COUNT(*) AS total FROM return_requests");
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT ${RETURN_COLUMNS} FROM ${CLAIM_TABLES} JOIN return_requests r ON r.order_item_id = oi.id
      ORDER BY ${open} DESC, IF(${open}, r.id, -r.id) LIMIT ? OFFSET ?`,
    [pageSize, (page - 1) * pageSize],
  );
  return { requests: rows as ReturnSummary[], total: counts[0]!.total };
}

export async function findReturn(id: number): Promise<ReturnRequest | null> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT ${RETURN_COLUMNS}, o.user_id AS userId, r.detail, r.image_urls AS imageUrls,
            r.reject_reason AS rejectReason, o.recipient, o.recipient_phone AS phone, o.zipcode, o.address
       FROM ${CLAIM_TABLES} JOIN return_requests r ON r.order_item_id = oi.id WHERE r.id = ?`,
    [id],
  );
  return (rows[0] as ReturnRequest | undefined) ?? null;
}
