import type { ResultSetHeader, RowDataPacket } from "mysql2";
import type { PoolConnection } from "mysql2/promise";
import { pool } from "../../db.ts";
import type { Grade, GradePrices } from "./buyback-prices.repository.ts";
import type { BuybackItem, BuybackStatus, PayoutMethod } from "./buyback-requests.repository.ts";

export type InspectedItem = Pick<BuybackItem, "id" | "requestedGrade" | "expectedPrice" | "finalPrice" | "decision"> & {
  gradePrices: GradePrices;
};

export async function findItems(requestId: number, conn: Pick<PoolConnection, "execute"> = pool): Promise<InspectedItem[]> {
  const [rows] = await conn.execute<RowDataPacket[]>(
    `SELECT id, requested_grade AS requestedGrade, expected_price AS expectedPrice, final_price AS finalPrice, decision,
            grade_prices AS gradePrices
       FROM buyback_items WHERE request_id = ? ORDER BY id`,
    [requestId],
  );
  return rows as InspectedItem[];
}

export type Judgement = {
  id: number;
  judgedGrade: Grade | "REJECT";
  finalPrice: number | null;
  decision: BuybackItem["decision"];
};

export async function saveJudgement(conn: PoolConnection, { id, judgedGrade, finalPrice, decision }: Judgement): Promise<void> {
  await conn.execute("UPDATE buyback_items SET judged_grade = ?, final_price = ?, decision = ? WHERE id = ?", [
    judgedGrade,
    finalPrice,
    decision,
    id,
  ]);
}

export async function saveDecision(conn: PoolConnection, id: number, decision: "ACCEPTED" | "RETURNED"): Promise<void> {
  await conn.execute("UPDATE buyback_items SET decision = ? WHERE id = ? AND decision = 'PENDING'", [decision, id]);
}

export async function markReplyWait(conn: PoolConnection, id: number): Promise<boolean> {
  const [result] = await conn.execute<ResultSetHeader>(
    `UPDATE buyback_requests SET status = 'REPLY_WAIT', reply_deadline = NOW() + INTERVAL 3 DAY
      WHERE id = ? AND status = 'INSPECTING'`,
    [id],
  );
  return result.affectedRows === 1;
}

export async function markDecided(
  conn: PoolConnection,
  id: number,
  from: BuybackStatus,
  result: { status: BuybackStatus; finalAmount: number; returnFee: number },
): Promise<boolean> {
  const [updated] = await conn.execute<ResultSetHeader>(
    "UPDATE buyback_requests SET status = ?, final_amount = ?, return_fee = ? WHERE id = ? AND status = ?",
    [result.status, result.finalAmount, result.returnFee, id, from],
  );
  return updated.affectedRows === 1;
}

export type RequestOwner = { id: number; userId: number; requestNo: string; payoutMethod: PayoutMethod };

// 응답 기한이 지난 신청
export async function findReplyExpired(): Promise<RequestOwner[]> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT id, user_id AS userId, request_no AS requestNo, payout_method AS payoutMethod
       FROM buyback_requests WHERE status = 'REPLY_WAIT' AND reply_deadline < NOW() ORDER BY id`,
  );
  return rows as RequestOwner[];
}
