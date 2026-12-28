import type { RowDataPacket } from "mysql2";
import type { PoolConnection } from "mysql2/promise";
import { pool } from "../../db.ts";

export type UnshippedDelivery = {
  id: number;
  sellerId: number;
  userId: number;
  orderId: number;
  orderNo: string;
  itemIds: number[];
};

// 발송 기한이 지나도록 판매 회원이 보내지 않은 배송과 그 안의 취소할 상품
export async function findUnshipped(): Promise<UnshippedDelivery[]> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT d.id, d.seller_id AS sellerId, o.user_id AS userId, o.id AS orderId, o.order_no AS orderNo,
            JSON_ARRAYAGG(oi.id) AS itemIds
       FROM deliveries d JOIN orders o ON o.id = d.order_id JOIN order_items oi ON oi.delivery_id = d.id
      WHERE d.status = 'READY' AND d.ship_deadline < NOW() AND d.seller_id IS NOT NULL
        AND o.status = 'PAID' AND oi.status = 'ORDERED'
      GROUP BY d.id ORDER BY d.id`,
  );
  return rows as UnshippedDelivery[];
}

export type Warning = { warnings: number; restrictedUntil: Date | null };

// 미발송 경고를 한 번 더하고, 3회가 되면 30일 동안 판매를 제한한다 (FR-MK-06).
// 제한이 끝났는데 아직 초기화하지 않았으면 0회부터 센다. (MySQL은 앞에서 바꾼 unshipped_warnings로 뒤를 계산한다.)
export async function addWarning(conn: PoolConnection, sellerId: number): Promise<Warning> {
  await conn.execute(
    `UPDATE users
        SET unshipped_warnings = IF(sell_restricted_until <= NOW(), 0, unshipped_warnings) + 1,
            sell_restricted_until = CASE WHEN unshipped_warnings = 3 THEN NOW() + INTERVAL 30 DAY
                                         WHEN sell_restricted_until <= NOW() THEN NULL
                                         ELSE sell_restricted_until END
      WHERE id = ?`,
    [sellerId],
  );
  const [rows] = await conn.execute<RowDataPacket[]>(
    "SELECT unshipped_warnings AS warnings, sell_restricted_until AS restrictedUntil FROM users WHERE id = ?",
    [sellerId],
  );
  return rows[0] as Warning;
}

// 예약 작업: 제한 기간이 끝난 회원의 경고 횟수를 초기화하고 제한을 푼다 (FR-MK-06).
export async function endRestrictions(): Promise<void> {
  await pool.execute(
    "UPDATE users SET unshipped_warnings = 0, sell_restricted_until = NULL WHERE sell_restricted_until <= NOW()",
  );
}
