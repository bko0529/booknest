import type { ResultSetHeader, RowDataPacket } from "mysql2";
import type { PoolConnection } from "mysql2/promise";
import { pool } from "../../db.ts";
import type { SupportCategory } from "./faqs.repository.ts";

export const INQUIRY_STATUSES = ["WAITING", "ANSWERED"] as const;
export type InquiryStatus = (typeof INQUIRY_STATUSES)[number];

export type InquiryInput = {
  category: SupportCategory;
  title: string;
  content: string;
  orderItemId: number | null;
  buybackRequestId: number | null;
};
export type InquirySummary = {
  id: number;
  category: SupportCategory;
  title: string;
  status: InquiryStatus;
  createdAt: Date;
};
// 첨부한 주문 상품이나 매입 신청. bought는 문의한 회원이 산 상품인지 알려준다.
export type InquiryTarget =
  | { kind: "ORDER_ITEM"; id: number; orderId: number; orderNo: string; title: string; bought: boolean }
  | { kind: "BUYBACK"; id: number; requestNo: string; title: string };
export type Inquiry = InquirySummary & {
  userId: number;
  content: string;
  imageUrls: string[];
  answer: string | null;
  answeredAt: Date | null;
  target: InquiryTarget | null;
};

const SUMMARY = "q.id, q.category, q.title, q.status, q.created_at AS createdAt";
const FIRST_BUYBACK_TITLE = `(SELECT b.title FROM buyback_items i JOIN books b ON b.id = i.book_id
  WHERE i.request_id = r.id ORDER BY i.id LIMIT 1)`;
const toJson = (imageUrls: string[]) => (imageUrls.length > 0 ? JSON.stringify(imageUrls) : null);

export async function findMyInquiries(
  userId: number,
  page: number,
  pageSize: number,
): Promise<{ inquiries: InquirySummary[]; total: number }> {
  const [counts] = await pool.execute<RowDataPacket[]>("SELECT COUNT(*) AS total FROM inquiries WHERE user_id = ?", [userId]);
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT ${SUMMARY} FROM inquiries q WHERE q.user_id = ? ORDER BY q.id DESC LIMIT ? OFFSET ?`,
    [userId, pageSize, (page - 1) * pageSize],
  );
  return { inquiries: rows as InquirySummary[], total: counts[0]!.total };
}

export type InquiryFilter = { category?: SupportCategory; status?: InquiryStatus };

// 관리자에게는 오래된 문의부터 보여준다 (FR-CS-04).
export async function findInquiries(
  { category, status }: InquiryFilter,
  page: number,
  pageSize: number,
): Promise<{ inquiries: (InquirySummary & { nickname: string })[]; total: number }> {
  const where = "(? IS NULL OR q.category = ?) AND (? IS NULL OR q.status = ?)";
  const values = [category ?? null, category ?? null, status ?? null, status ?? null];
  const [counts] = await pool.query<RowDataPacket[]>(`SELECT COUNT(*) AS total FROM inquiries q WHERE ${where}`, values);
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT ${SUMMARY}, IF(u.status = 'WITHDRAWN', '탈퇴한 회원', u.nickname) AS nickname
       FROM inquiries q JOIN users u ON u.id = q.user_id
      WHERE ${where} ORDER BY q.created_at, q.id LIMIT ? OFFSET ?`,
    [...values, pageSize, (page - 1) * pageSize],
  );
  return { inquiries: rows as (InquirySummary & { nickname: string })[], total: counts[0]!.total };
}

export async function findInquiry(id: number): Promise<(Inquiry & { nickname: string }) | null> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT ${SUMMARY}, q.user_id AS userId, q.content, IFNULL(q.image_urls, JSON_ARRAY()) AS imageUrls, q.answer,
            q.answered_at AS answeredAt, IF(u.status = 'WITHDRAWN', '탈퇴한 회원', u.nickname) AS nickname,
            CASE
              WHEN oi.id IS NOT NULL THEN JSON_OBJECT('kind', 'ORDER_ITEM', 'id', oi.id, 'orderId', o.id, 'orderNo', o.order_no,
                'title', b.title, 'bought', IF(o.user_id = q.user_id, CAST('true' AS JSON), CAST('false' AS JSON)))
              WHEN r.id IS NOT NULL THEN JSON_OBJECT('kind', 'BUYBACK', 'id', r.id, 'requestNo', r.request_no,
                'title', ${FIRST_BUYBACK_TITLE})
            END AS target
       FROM inquiries q JOIN users u ON u.id = q.user_id
       LEFT JOIN order_items oi ON oi.id = q.order_item_id LEFT JOIN orders o ON o.id = oi.order_id
       LEFT JOIN products p ON p.id = oi.product_id LEFT JOIN books b ON b.id = p.book_id
       LEFT JOIN buyback_requests r ON r.id = q.buyback_request_id
      WHERE q.id = ?`,
    [id],
  );
  return (rows[0] as (Inquiry & { nickname: string }) | undefined) ?? null;
}

export async function insertInquiry(userId: number, inquiry: InquiryInput & { imageUrls: string[] }): Promise<number> {
  const [result] = await pool.execute<ResultSetHeader>(
    `INSERT INTO inquiries (user_id, category, title, content, image_urls, order_item_id, buyback_request_id)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      userId,
      inquiry.category,
      inquiry.title,
      inquiry.content,
      toJson(inquiry.imageUrls),
      inquiry.orderItemId,
      inquiry.buybackRequestId,
    ],
  );
  return result.insertId;
}

export type InquiryState = { userId: number; status: InquiryStatus; imageUrls: string[] };

export async function lockInquiry(conn: PoolConnection, id: number): Promise<InquiryState | null> {
  const [rows] = await conn.execute<RowDataPacket[]>(
    `SELECT user_id AS userId, status, IFNULL(image_urls, JSON_ARRAY()) AS imageUrls FROM inquiries WHERE id = ? FOR UPDATE`,
    [id],
  );
  return (rows[0] as InquiryState | undefined) ?? null;
}

export async function updateInquiry(
  conn: PoolConnection,
  id: number,
  inquiry: InquiryInput & { imageUrls: string[] },
): Promise<void> {
  await conn.execute(
    `UPDATE inquiries SET category = ?, title = ?, content = ?, image_urls = ?, order_item_id = ?, buyback_request_id = ?
      WHERE id = ? AND status = 'WAITING'`,
    [
      inquiry.category,
      inquiry.title,
      inquiry.content,
      toJson(inquiry.imageUrls),
      inquiry.orderItemId,
      inquiry.buybackRequestId,
      id,
    ],
  );
}

export async function deleteInquiry(conn: PoolConnection, id: number): Promise<void> {
  await conn.execute("DELETE FROM inquiries WHERE id = ? AND status = 'WAITING'", [id]);
}

export async function saveAnswer(id: number, adminId: number, answer: string): Promise<boolean> {
  const [result] = await pool.execute<ResultSetHeader>(
    `UPDATE inquiries SET status = 'ANSWERED', answer = ?, answered_by = ?, answered_at = NOW()
      WHERE id = ? AND status = 'WAITING'`,
    [answer, adminId, id],
  );
  return result.affectedRows === 1;
}

// 문의한 회원과 관리자(userId가 null)만 볼 수 있다.
export async function canSeeInquiryImage(url: string, userId: number | null): Promise<boolean> {
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT 1 FROM inquiries WHERE ? MEMBER OF (image_urls) AND (? IS NULL OR user_id = ?) LIMIT 1",
    [url, userId, userId],
  );
  return rows.length > 0;
}

// ---------- 첨부할 내역 ----------

export type OrderTarget = { id: number; orderNo: string; title: string; orderedAt: Date; bought: boolean; memberTrade: boolean };
export type BuybackTarget = { id: number; requestNo: string; title: string; createdAt: Date };

// 결제한 주문 가운데 내가 산 상품과 내가 판 회원 중고
const MY_ITEMS = `FROM order_items oi JOIN orders o ON o.id = oi.order_id AND o.status = 'PAID'
  JOIN products p ON p.id = oi.product_id JOIN books b ON b.id = p.book_id
 WHERE (o.user_id = ? OR p.seller_id = ?)`;

const ORDER_TARGET = `SELECT oi.id, o.order_no AS orderNo, b.title, o.created_at AS orderedAt,
  o.user_id = ? AS bought, p.type = 'MEMBER' AS memberTrade`;

const toOrderTarget = (row: RowDataPacket) =>
  ({ ...row, bought: Boolean(row.bought), memberTrade: Boolean(row.memberTrade) }) as OrderTarget;

export async function findOrderTargets(userId: number, limit: number): Promise<OrderTarget[]> {
  const [rows] = await pool.query<RowDataPacket[]>(`${ORDER_TARGET} ${MY_ITEMS} ORDER BY oi.id DESC LIMIT ?`, [
    userId,
    userId,
    userId,
    limit,
  ]);
  return rows.map(toOrderTarget);
}

export async function findOrderTarget(userId: number, itemId: number): Promise<OrderTarget | null> {
  const [rows] = await pool.query<RowDataPacket[]>(`${ORDER_TARGET} ${MY_ITEMS} AND oi.id = ?`, [userId, userId, userId, itemId]);
  return rows[0] ? toOrderTarget(rows[0]) : null;
}

export async function findBuybackTargets(userId: number, limit: number): Promise<BuybackTarget[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT r.id, r.request_no AS requestNo, r.created_at AS createdAt, ${FIRST_BUYBACK_TITLE} AS title
       FROM buyback_requests r WHERE r.user_id = ? ORDER BY r.id DESC LIMIT ?`,
    [userId, limit],
  );
  return rows as BuybackTarget[];
}

export async function isMyBuyback(userId: number, id: number): Promise<boolean> {
  const [rows] = await pool.execute<RowDataPacket[]>("SELECT 1 FROM buyback_requests WHERE id = ? AND user_id = ?", [id, userId]);
  return rows.length > 0;
}
