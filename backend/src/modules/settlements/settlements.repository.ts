import type { RowDataPacket } from "mysql2";
import type { PoolConnection } from "mysql2/promise";
import { pool } from "../../db.ts";
import type { TradeState } from "../member-products/member-products.repository.ts";
import type { SettlementAccount } from "../users/settlement-account.repository.ts";

export const SETTLEMENT_STATUSES = ["SCHEDULED", "DONE", "HOLD"] as const;
export type SettlementStatus = (typeof SETTLEMENT_STATUSES)[number];

// 실제 판매 금액. 주문 당시 가격(수락된 제안 가격 포함)에서 묶음 할인을 뺀다.
const SALE_AMOUNT = "oi.unit_price * oi.quantity - oi.discount_amount";

// 정산할 판매 금액과, 이 배송에서 아직 정산하지 않은 배송비
export async function findSaleToSettle(
  conn: PoolConnection,
  itemId: number,
): Promise<{ saleAmount: number; shippingFee: number }> {
  const [rows] = await conn.execute<RowDataPacket[]>(
    `SELECT ${SALE_AMOUNT} AS saleAmount,
            IF(EXISTS (SELECT 1 FROM settlements s JOIN order_items other ON other.id = s.order_item_id
                        WHERE other.delivery_id = d.id), 0, d.shipping_fee) AS shippingFee
       FROM order_items oi JOIN deliveries d ON d.id = oi.delivery_id WHERE oi.id = ?`,
    [itemId],
  );
  return rows[0] as { saleAmount: number; shippingFee: number };
}

export async function insertSettlement(
  conn: PoolConnection,
  settlement: {
    userId: number;
    // 회원 중고 판매 대금이면 주문 상품 번호, 매입 대금이면 매입 신청 번호 중 하나만 넣는다.
    itemId?: number;
    buybackRequestId?: number;
    fee: number;
    shippingFee: number;
    amount: number;
    scheduledDate: string;
  },
): Promise<void> {
  await conn.execute(
    `INSERT INTO settlements (user_id, order_item_id, buyback_request_id, fee, shipping_fee, amount, scheduled_date)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      settlement.userId,
      settlement.itemId ?? null,
      settlement.buybackRequestId ?? null,
      settlement.fee,
      settlement.shippingFee,
      settlement.amount,
      settlement.scheduledDate,
    ],
  );
}

export type DueSettlement = {
  id: number;
  userId: number;
  // 회원 중고 판매 대금이면 null
  buybackRequestId: number | null;
  amount: number;
  status: "SCHEDULED" | "HOLD";
  account: SettlementAccount;
};

// 정산 예정일이 된 금액과 지금 등록된 계좌. 지난번에 보내지 못한 금액도 들어간다.
export async function findDue(today: string): Promise<DueSettlement[]> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT s.id, s.user_id AS userId, s.buyback_request_id AS buybackRequestId, s.amount, s.status,
            JSON_OBJECT('bankName', u.bank_name, 'accountNumber', u.account_number,
                        'accountHolder', u.account_holder) AS account
       FROM settlements s JOIN users u ON u.id = s.user_id
      WHERE s.status IN ('SCHEDULED', 'HOLD') AND s.scheduled_date <= ? ORDER BY s.id`,
    [today],
  );
  return rows as DueSettlement[];
}

// 매입 대금이면 매입 신청도 함께 정산 완료로 바꾼다 (FR-BB-08).
export async function markDone(id: number): Promise<void> {
  await pool.execute(
    `UPDATE settlements s LEFT JOIN buyback_requests r ON r.id = s.buyback_request_id AND r.status = 'CONFIRMED'
        SET s.status = 'DONE', s.settled_at = NOW(), r.status = 'COMPLETED'
      WHERE s.id = ? AND s.status IN ('SCHEDULED', 'HOLD')`,
    [id],
  );
}

export async function markHold(id: number, retryDate: string): Promise<void> {
  await pool.execute(
    "UPDATE settlements SET status = 'HOLD', scheduled_date = ? WHERE id = ? AND status IN ('SCHEDULED', 'HOLD')",
    [retryDate, id],
  );
}

type SoldItem = {
  id: number; // 주문 상품 번호
  title: string;
  coverUrl: string | null;
  grade: "BEST" | "GOOD" | "FAIR";
  saleAmount: number;
  orderNo: string;
};
export type Settlement = SoldItem & {
  status: SettlementStatus;
  // 분쟁 중인 상품은 아직 정산할 금액이 정해지지 않아 아래 값이 모두 null이다.
  fee: number | null;
  shippingFee: number | null;
  amount: number | null;
  scheduledDate: string | null;
  confirmedAt: Date | null;
  settledAt: Date | null;
};

const SOLD_ITEM = `oi.id, b.title, b.cover_url AS coverUrl, p.grade, ${SALE_AMOUNT} AS saleAmount, o.order_no AS orderNo`;
const SOLD_BY_ME = `FROM order_items oi JOIN deliveries d ON d.id = oi.delivery_id JOIN orders o ON o.id = oi.order_id
  JOIN products p ON p.id = oi.product_id JOIN books b ON b.id = p.book_id
  LEFT JOIN settlements s ON s.order_item_id = oi.id
  WHERE d.seller_id = ? AND o.status = 'PAID'`;

// 분쟁 중인 상품은 정산을 보류한다 (FR-MK-07). 거래가 완료되기 전이라 settlements에는 아직 없다.
const STATUS = "IF(oi.status = 'DISPUTED', 'HOLD', s.status)";

export async function countSettlements(userId: number): Promise<Record<SettlementStatus, number>> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT ${STATUS} AS status, COUNT(*) AS count ${SOLD_BY_ME} AND ${STATUS} IS NOT NULL GROUP BY 1`,
    [userId],
  );
  return { SCHEDULED: 0, DONE: 0, HOLD: 0, ...Object.fromEntries(rows.map((row) => [row.status, row.count])) };
}

// 분쟁 중인 상품을 먼저, 그다음은 최근에 거래 완료된 것부터 보여준다.
export async function findSettlements(
  userId: number,
  status: SettlementStatus,
  page: number,
  pageSize: number,
): Promise<Settlement[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT ${SOLD_ITEM}, ${STATUS} AS status, s.fee, s.shipping_fee AS shippingFee, s.amount,
            DATE_FORMAT(s.scheduled_date, '%Y-%m-%d') AS scheduledDate, oi.confirmed_at AS confirmedAt,
            s.settled_at AS settledAt
       ${SOLD_BY_ME} AND ${STATUS} = ? ORDER BY s.id IS NULL DESC, s.id DESC, oi.id DESC LIMIT ? OFFSET ?`,
    [userId, status, pageSize, (page - 1) * pageSize],
  );
  return rows as Settlement[];
}

export type Sale = SoldItem &
  Pick<TradeState, "itemStatus" | "deliveryStatus"> & {
    orderedAt: Date;
    carrier: string | null;
    trackingNo: string | null;
    disputeId: number | null;
  };

// 결제완료된 주문에서 내가 판 상품. 취소된 거래도 남아 있다.
export async function findSales(userId: number, page: number, pageSize: number): Promise<{ sales: Sale[]; total: number }> {
  const [counts] = await pool.execute<RowDataPacket[]>(`SELECT COUNT(*) AS total ${SOLD_BY_ME}`, [userId]);
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT ${SOLD_ITEM}, oi.status AS itemStatus, d.status AS deliveryStatus, o.created_at AS orderedAt, d.carrier,
            d.tracking_no AS trackingNo, (SELECT id FROM disputes WHERE order_item_id = oi.id) AS disputeId
       ${SOLD_BY_ME} ORDER BY oi.id DESC LIMIT ? OFFSET ?`,
    [userId, pageSize, (page - 1) * pageSize],
  );
  return { sales: rows as Sale[], total: counts[0]!.total };
}
