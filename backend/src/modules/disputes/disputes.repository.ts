import type { ResultSetHeader, RowDataPacket } from "mysql2";
import type { PoolConnection } from "mysql2/promise";
import { pool } from "../../db.ts";
import type { Tracking } from "../../external/courier.ts";
import { changed } from "../orders/order-refund.repository.ts";

export const DISPUTE_REASONS = ["GRADE_MISMATCH", "WRONG_BOOK", "NOT_RECEIVED"] as const;
export type DisputeReason = (typeof DISPUTE_REASONS)[number];
// 소명 대기 → 판정 대기 → (반송 대기) → 환불 종료 또는 정산 종료
export type DisputeStatus = "REPLY_WAIT" | "JUDGE_WAIT" | "RETURN_WAIT" | "CLOSED_REFUND" | "CLOSED_SETTLE";

export const markDisputed = (conn: PoolConnection, itemId: number) =>
  changed(conn, "UPDATE order_items SET status = 'DISPUTED' WHERE id = ? AND status = 'ORDERED'", [itemId]);

export async function insertDispute(
  conn: PoolConnection,
  itemId: number,
  { reason, detail, imageUrls }: { reason: DisputeReason; detail: string; imageUrls: string[] },
): Promise<number> {
  const [result] = await conn.execute<ResultSetHeader>(
    `INSERT INTO disputes (order_item_id, reason, detail, image_urls, reply_deadline)
     VALUES (?, ?, ?, ?, NOW() + INTERVAL 3 DAY)`,
    [itemId, reason, detail, toJson(imageUrls)],
  );
  return result.insertId;
}

const toJson = (urls: string[]) => (urls.length > 0 ? JSON.stringify(urls) : null);

export type DisputeSummary = {
  id: number;
  itemId: number;
  reason: DisputeReason;
  status: DisputeStatus;
  openedAt: Date;
  replied: 0 | 1;
  title: string;
  grade: string;
  amount: number;
  orderId: number;
  orderNo: string;
  buyerNickname: string;
  sellerNickname: string;
};
export type Dispute = DisputeSummary & {
  buyerId: number;
  sellerId: number;
  detail: string;
  imageUrls: string[] | null;
  reply: string | null;
  replyImageUrls: string[] | null;
  replyDeadline: Date;
  canReply: 0 | 1;
  returnDeadline: Date | null;
  returnCarrier: string | null;
  returnTrackingNo: string | null;
  canSendBack: 0 | 1;
  closedAt: Date | null;
  refundAmount: number | null;
  refundPoint: number | null;
  carrier: string | null; // 판매 회원이 처음 보낸 택배
  trackingNo: string | null;
  restrictedUntil: Date | null; // 판매 회원이 판매 제한 중일 때만 있다
};

// 아래 SQL에서는 disputes를 dp로 부른다.
const nickname = (user: string) => `IF(${user}.status = 'WITHDRAWN', '탈퇴한 회원', ${user}.nickname)`;
const SUMMARY_COLUMNS = `dp.id, oi.id AS itemId, dp.reason, dp.status, dp.created_at AS openedAt,
  dp.reply IS NOT NULL AS replied, b.title, p.grade, oi.unit_price * oi.quantity - oi.discount_amount AS amount,
  o.id AS orderId, o.order_no AS orderNo, ${nickname("buyer")} AS buyerNickname, ${nickname("seller")} AS sellerNickname`;
const TABLES = `disputes dp JOIN order_items oi ON oi.id = dp.order_item_id JOIN orders o ON o.id = oi.order_id
  JOIN deliveries d ON d.id = oi.delivery_id JOIN products p ON p.id = oi.product_id JOIN books b ON b.id = p.book_id
  JOIN users buyer ON buyer.id = o.user_id JOIN users seller ON seller.id = d.seller_id`;
const CAN_REPLY = "dp.status = 'REPLY_WAIT' AND dp.reply_deadline >= NOW()";
const CAN_SEND_BACK =
  "dp.status = 'RETURN_WAIT' AND dp.return_tracking_no IS NULL AND dp.return_deadline >= NOW()";

export async function findDispute(id: number): Promise<Dispute | null> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT ${SUMMARY_COLUMNS}, o.user_id AS buyerId, d.seller_id AS sellerId, dp.detail, dp.image_urls AS imageUrls,
            dp.reply, dp.reply_image_urls AS replyImageUrls, dp.reply_deadline AS replyDeadline,
            ${CAN_REPLY} AS canReply,
            dp.return_deadline AS returnDeadline, dp.return_carrier AS returnCarrier,
            dp.return_tracking_no AS returnTrackingNo,
            ${CAN_SEND_BACK} AS canSendBack,
            dp.closed_at AS closedAt, oi.refund_amount AS refundAmount, oi.refund_point AS refundPoint,
            d.carrier, d.tracking_no AS trackingNo,
            IF(seller.sell_restricted_until > NOW(), seller.sell_restricted_until, NULL) AS restrictedUntil
       FROM ${TABLES} WHERE dp.id = ?`,
    [id],
  );
  return (rows[0] as Dispute | undefined) ?? null;
}

// 관리자가 판정할 분쟁을 먼저, 그다음 진행 중인 분쟁, 끝난 분쟁 순서로 보여준다. 끝난 것은 최근 것부터이다.
export async function findDisputes(
  page: number,
  pageSize: number,
): Promise<{ disputes: DisputeSummary[]; total: number }> {
  const [counts] = await pool.execute<RowDataPacket[]>("SELECT COUNT(*) AS total FROM disputes");
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT ${SUMMARY_COLUMNS} FROM ${TABLES}
      ORDER BY dp.status = 'JUDGE_WAIT' DESC, dp.closed_at IS NULL DESC, IF(dp.closed_at IS NULL, dp.id, -dp.id)
      LIMIT ? OFFSET ?`,
    [pageSize, (page - 1) * pageSize],
  );
  return { disputes: rows as DisputeSummary[], total: counts[0]!.total };
}

// 신고한 회원과 판매 회원만 사진을 볼 수 있다. userId가 null이면 관리자이다.
export async function canSeeImage(url: string, userId: number | null): Promise<boolean> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT 1 FROM ${TABLES}
      WHERE (? MEMBER OF (dp.image_urls) OR ? MEMBER OF (dp.reply_image_urls))
        AND (? IS NULL OR o.user_id = ? OR d.seller_id = ?) LIMIT 1`,
    [url, url, userId, userId, userId],
  );
  return rows.length > 0;
}

export async function saveReply(id: number, reply: string, imageUrls: string[]): Promise<boolean> {
  const [result] = await pool.execute<ResultSetHeader>(
    `UPDATE disputes dp SET dp.status = 'JUDGE_WAIT', dp.reply = ?, dp.reply_image_urls = ?
      WHERE dp.id = ? AND ${CAN_REPLY}`,
    [reply, toJson(imageUrls), id],
  );
  return result.affectedRows === 1;
}

// 예약 작업: 3일 안에 소명하지 않은 분쟁을 판정 대기로 바꾼다 (FR-MK-09).
export async function expireReplies(): Promise<void> {
  await pool.execute("UPDATE disputes SET status = 'JUDGE_WAIT' WHERE status = 'REPLY_WAIT' AND reply_deadline < NOW()");
}

export async function markReturnWait(id: number): Promise<boolean> {
  const [result] = await pool.execute<ResultSetHeader>(
    `UPDATE disputes SET status = 'RETURN_WAIT', return_deadline = NOW() + INTERVAL 7 DAY
      WHERE id = ? AND status = 'JUDGE_WAIT'`,
    [id],
  );
  return result.affectedRows === 1;
}

export async function saveReturnTracking(id: number, { carrier, trackingNo }: Tracking): Promise<boolean> {
  const [result] = await pool.execute<ResultSetHeader>(
    `UPDATE disputes dp SET dp.return_carrier = ?, dp.return_tracking_no = ? WHERE dp.id = ? AND ${CAN_SEND_BACK}`,
    [carrier, trackingNo, id],
  );
  return result.affectedRows === 1;
}

// 반송했지만 아직 판매 회원에게 도착하지 않은 분쟁
export async function findSentBack(): Promise<(Tracking & { id: number })[]> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT id, return_carrier AS carrier, return_tracking_no AS trackingNo FROM disputes
      WHERE status = 'RETURN_WAIT' AND return_tracking_no IS NOT NULL ORDER BY id`,
  );
  return rows as (Tracking & { id: number })[];
}

const RETURN_EXPIRED = "status = 'RETURN_WAIT' AND return_tracking_no IS NULL AND return_deadline < NOW()";

export async function findReturnExpired(): Promise<number[]> {
  const [rows] = await pool.execute<RowDataPacket[]>(`SELECT id FROM disputes WHERE ${RETURN_EXPIRED} ORDER BY id`);
  return rows.map((row) => row.id);
}

// 관리자가 정산으로 판정했거나, 반송 기한이 지났을 때 정산으로 끝낸다.
export const closeAsSettled = (conn: PoolConnection, id: number, by: "JUDGE" | "RETURN_EXPIRED") =>
  changed(
    conn,
    `UPDATE disputes SET status = 'CLOSED_SETTLE', closed_at = NOW()
      WHERE id = ? AND ${by === "JUDGE" ? "status = 'JUDGE_WAIT'" : RETURN_EXPIRED}`,
    [id],
  );

export const markItemSettled = (conn: PoolConnection, itemId: number) =>
  changed(
    conn,
    "UPDATE order_items SET status = 'CONFIRMED', confirmed_at = NOW() WHERE id = ? AND status = 'DISPUTED'",
    [itemId],
  );

export type BeforeRefund = "JUDGE_WAIT" | "RETURN_WAIT";
export const closeAsRefunded = (conn: PoolConnection, id: number, from: BeforeRefund) =>
  changed(conn, "UPDATE disputes SET status = 'CLOSED_REFUND', closed_at = NOW() WHERE id = ? AND status = ?", [id, from]);

export const undoRefunded = (conn: PoolConnection, id: number, to: BeforeRefund) =>
  changed(conn, "UPDATE disputes SET status = ?, closed_at = NULL WHERE id = ? AND status = 'CLOSED_REFUND'", [to, id]);

// 30일 동안 새로 판매 등록하지 못하게 한다 (FR-MK-06). 이미 제한 중이면 false
// 제한이 끝났는데 아직 초기화하지 않은 경고 횟수는 0회로 되돌린다.
export async function restrictSeller(sellerId: number): Promise<boolean> {
  const [result] = await pool.execute<ResultSetHeader>(
    `UPDATE users SET unshipped_warnings = IF(sell_restricted_until <= NOW(), 0, unshipped_warnings),
            sell_restricted_until = NOW() + INTERVAL 30 DAY
      WHERE id = ? AND (sell_restricted_until IS NULL OR sell_restricted_until <= NOW())`,
    [sellerId],
  );
  return result.affectedRows === 1;
}
