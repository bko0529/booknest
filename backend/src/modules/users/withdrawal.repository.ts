import type { ResultSetHeader, RowDataPacket } from "mysql2";
import type { PoolConnection } from "mysql2/promise";
import { pool } from "../../db.ts";

export type Unfinished = Record<"ORDER" | "SALE" | "RETURN" | "DISPUTE" | "BUYBACK" | "PRODUCT" | "SETTLEMENT", number>;

const ITEMS = `FROM order_items oi JOIN orders o ON o.id = oi.order_id JOIN deliveries d ON d.id = oi.delivery_id`;

// 아직 끝나지 않은 일을 종류별로 센다 (FR-UM-07). 구매확정하기 전의 주문도 끝나지 않은 것이다.
export async function countUnfinished(userId: number, conn: Pick<PoolConnection, "execute"> = pool): Promise<Unfinished> {
  const [rows] = await conn.execute<RowDataPacket[]>(
    `SELECT
       (SELECT COUNT(DISTINCT o.id) ${ITEMS}
         WHERE o.user_id = me.id AND o.status IN ('PENDING', 'PAID') AND oi.status = 'ORDERED') AS \`ORDER\`,
       (SELECT COUNT(*) ${ITEMS} WHERE d.seller_id = me.id AND o.status = 'PAID' AND oi.status = 'ORDERED') AS SALE,
       (SELECT COUNT(*) ${ITEMS} WHERE o.user_id = me.id AND oi.status = 'RETURN_REQUESTED') AS \`RETURN\`,
       (SELECT COUNT(*) ${ITEMS} WHERE (o.user_id = me.id OR d.seller_id = me.id) AND oi.status = 'DISPUTED') AS DISPUTE,
       (SELECT COUNT(*) FROM buyback_requests
         WHERE user_id = me.id AND status NOT IN ('COMPLETED', 'RETURNED', 'CANCELED')) AS BUYBACK,
       (SELECT COUNT(*) FROM products WHERE seller_id = me.id AND status IN ('ON_SALE', 'HELD')) AS PRODUCT,
       (SELECT COUNT(*) FROM settlements WHERE user_id = me.id AND status IN ('SCHEDULED', 'HOLD')) AS SETTLEMENT
     FROM (SELECT ? AS id) me`,
    [userId],
  );
  return rows[0] as Unfinished;
}

// 회원 줄은 거래 기록이 가리키므로 남기고 개인정보만 지운다. 로그인을 확인한 뒤 이미 탈퇴했으면 false.
// 닉네임은 겹칠 수 없는 값이라, 다른 회원이 미리 쓸 수 없게 추측할 수 없는 값을 받는다.
export async function eraseUser(conn: PoolConnection, userId: number, nickname: string): Promise<boolean> {
  const [result] = await conn.execute<ResultSetHeader>(
    `UPDATE users SET status = 'WITHDRAWN', email = CONCAT('withdrawn_', id), password_hash = '', name = '탈퇴한 회원',
            nickname = ?, phone = NULL, birth_date = NULL, bank_name = NULL, account_number = NULL, account_holder = NULL
      WHERE id = ? AND status = 'ACTIVE'`,
    [nickname, userId],
  );
  return result.affectedRows === 1;
}

// 거래 기록이 아닌, 회원 혼자 쓰던 자료. 독서 기록은 책장과 함께 지워진다.
const PRIVATE_TABLES = [
  "sessions",
  "addresses",
  "notifications",
  "cart_items",
  "wishlists",
  "bookshelf_items",
  "listing_drafts",
];

export async function deletePrivateData(conn: PoolConnection, userId: number): Promise<void> {
  // 가격 제안은 판매 회원의 기록이기도 하므로 남기고, 끝나지 않은 것만 만료한다.
  await conn.execute(
    "UPDATE price_offers SET status = 'EXPIRED' WHERE buyer_id = ? AND status IN ('WAITING', 'ACCEPTED')",
    [userId],
  );
  for (const table of PRIVATE_TABLES) await conn.execute(`DELETE FROM ${table} WHERE user_id = ?`, [userId]);
}
