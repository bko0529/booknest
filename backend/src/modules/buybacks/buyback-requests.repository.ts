import type { ResultSetHeader, RowDataPacket } from "mysql2";
import type { PoolConnection } from "mysql2/promise";
import { pool } from "../../db.ts";
import type { Grade } from "./buyback-prices.repository.ts";

export type BuybackStatus =
  | "PICKUP_WAIT"
  | "PICKED_UP"
  | "INSPECTING"
  | "REPLY_WAIT"
  | "CONFIRMED"
  | "COMPLETED"
  | "RETURNED"
  | "CANCELED";
export type PayoutMethod = "CASH" | "POINT";

export type BuybackPrice = { bookId: number; isbn: string; grade: Grade; price: number; onSaleCount: number };

// 여러 도서의 등급별 매입가와, 지금 팔고 있는 직매입 중고의 수
export async function findBuybackPrices(isbns: string[]): Promise<BuybackPrice[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT b.id AS bookId, b.isbn, bp.grade, bp.price,
            (SELECT COUNT(*) FROM products p
              WHERE p.book_id = b.id AND p.type = 'BUYBACK' AND p.status = 'ON_SALE') AS onSaleCount
       FROM books b JOIN buyback_prices bp ON bp.book_id = b.id WHERE b.isbn IN (?)`,
    [isbns],
  );
  return rows as BuybackPrice[];
}

export type NewRequest = {
  requestNo: string;
  userId: number;
  payoutMethod: PayoutMethod;
  pickupNo: string;
  pickupAddress: string;
  items: { bookId: number; grade: Grade; price: number }[];
};

export async function insertRequest(conn: PoolConnection, request: NewRequest): Promise<number> {
  const [result] = await conn.execute<ResultSetHeader>(
    `INSERT INTO buyback_requests (request_no, user_id, payout_method, pickup_no, pickup_address) VALUES (?, ?, ?, ?, ?)`,
    [request.requestNo, request.userId, request.payoutMethod, request.pickupNo, request.pickupAddress],
  );
  await conn.query("INSERT INTO buyback_items (request_id, book_id, requested_grade, expected_price) VALUES ?", [
    request.items.map((item) => [result.insertId, item.bookId, item.grade, item.price]),
  ]);
  return result.insertId;
}

export type RequestSummary = {
  id: number;
  requestNo: string;
  status: BuybackStatus;
  payoutMethod: PayoutMethod;
  createdAt: Date;
  // 매입이 확정되기 전에는 null
  finalAmount: number | null;
};
const SUMMARY = `r.id, r.request_no AS requestNo, r.status, r.payout_method AS payoutMethod, r.created_at AS createdAt,
  r.final_amount AS finalAmount`;

export type RequestListItem = RequestSummary & { firstTitle: string; itemCount: number; expectedAmount: number };

export async function findRequests(
  userId: number,
  page: number,
  pageSize: number,
): Promise<{ requests: RequestListItem[]; total: number }> {
  const [counts] = await pool.execute<RowDataPacket[]>("SELECT COUNT(*) AS total FROM buyback_requests WHERE user_id = ?", [
    userId,
  ]);
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT ${SUMMARY},
            (SELECT b.title FROM buyback_items i JOIN books b ON b.id = i.book_id
              WHERE i.request_id = r.id ORDER BY i.id LIMIT 1) AS firstTitle,
            (SELECT COUNT(*) FROM buyback_items i WHERE i.request_id = r.id) AS itemCount,
            (SELECT CAST(SUM(i.expected_price) AS SIGNED) FROM buyback_items i WHERE i.request_id = r.id) AS expectedAmount
       FROM buyback_requests r WHERE r.user_id = ? ORDER BY r.id DESC LIMIT ? OFFSET ?`,
    [userId, pageSize, (page - 1) * pageSize],
  );
  return { requests: rows as RequestListItem[], total: counts[0]!.total };
}

export type RequestDetail = RequestSummary & { pickupNo: string | null; pickupAddress: string; returnFee: number };

// 내 신청이 아니거나 없으면 null
export async function findRequest(userId: number, id: number): Promise<RequestDetail | null> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT ${SUMMARY}, r.pickup_no AS pickupNo, r.pickup_address AS pickupAddress, r.return_fee AS returnFee
       FROM buyback_requests r WHERE r.id = ? AND r.user_id = ?`,
    [id, userId],
  );
  return (rows[0] as RequestDetail | undefined) ?? null;
}

export type BuybackItem = {
  id: number;
  title: string;
  coverUrl: string | null;
  requestedGrade: Grade;
  expectedPrice: number;
  judgedGrade: Grade | "REJECT" | null;
  finalPrice: number | null;
  decision: "PENDING" | "ACCEPTED" | "RETURNED";
};

export async function findRequestItems(requestId: number): Promise<BuybackItem[]> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT i.id, b.title, b.cover_url AS coverUrl, i.requested_grade AS requestedGrade, i.expected_price AS expectedPrice,
            i.judged_grade AS judgedGrade, i.final_price AS finalPrice, i.decision
       FROM buyback_items i JOIN books b ON b.id = i.book_id WHERE i.request_id = ? ORDER BY i.id`,
    [requestId],
  );
  return rows as BuybackItem[];
}

// 지금 상태가 from일 때만 바꾼다.
export async function changeRequestStatus(id: number, from: BuybackStatus, to: BuybackStatus): Promise<boolean> {
  const [result] = await pool.execute<ResultSetHeader>("UPDATE buyback_requests SET status = ? WHERE id = ? AND status = ?", [
    to,
    id,
    from,
  ]);
  return result.affectedRows > 0;
}

export async function findPickupWaiting(): Promise<{ id: number; requestNo: string }[]> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    "SELECT id, request_no AS requestNo FROM buyback_requests WHERE status = 'PICKUP_WAIT' ORDER BY id",
  );
  return rows as { id: number; requestNo: string }[];
}
