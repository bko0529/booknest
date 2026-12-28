import type { RowDataPacket } from "mysql2";
import { pool } from "../../db.ts";

export const PRODUCT_TYPES = ["NEW", "BUYBACK", "MEMBER"] as const;
export type ProductType = (typeof PRODUCT_TYPES)[number];
export type SalesRow = { type: ProductType; quantity: number; revenue: number };

// start 이상 end 미만에 구매확정된 상품을 유형별로 더한다.
// 새 책과 직매입 중고는 판매 금액이, 회원 중고는 정산할 때 뗀 수수료가 북네스트의 매출이다.
export async function sumConfirmedSales(start: Date, end: Date): Promise<SalesRow[]> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT p.type, SUM(oi.quantity) AS quantity,
            SUM(IF(p.type = 'MEMBER', COALESCE(s.fee, 0), oi.unit_price * oi.quantity - oi.discount_amount)) AS revenue
       FROM order_items oi
       JOIN products p ON p.id = oi.product_id
       LEFT JOIN settlements s ON s.order_item_id = oi.id
      WHERE oi.status = 'CONFIRMED' AND oi.confirmed_at >= ? AND oi.confirmed_at < ?
      GROUP BY p.type`,
    [start, end],
  );
  // SUM의 결과는 문자열로 온다.
  return rows.map((row) => ({ type: row.type, quantity: Number(row.quantity), revenue: Number(row.revenue) }));
}
