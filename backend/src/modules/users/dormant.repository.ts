import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { pool } from "../../db.ts";

// 한 번도 접속을 기록하지 않았으면 가입일을 최종 접속일로 본다. 관리자는 휴면 회원이 되지 않는다.
const LAST_ACTIVE = "COALESCE(u.last_active_at, u.created_at)";
const MEMBER = "u.role = 'USER' AND u.status = 'ACTIVE'";
// 마지막으로 접속한 뒤에 보낸 휴면 안내
const NOTICE = `SELECT 1 FROM notifications n
  WHERE n.user_id = u.id AND n.type = 'ACCOUNT' AND n.title = ? AND n.created_at > ${LAST_ACTIVE}`;

// 휴면 전환까지 30일 남았는데 아직 안내하지 않은 회원
export async function findUsersToNotice(noticeTitle: string): Promise<number[]> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT u.id FROM users u
      WHERE ${MEMBER} AND ${LAST_ACTIVE} <= NOW() - INTERVAL 1 YEAR + INTERVAL 30 DAY AND NOT EXISTS (${NOTICE})
      ORDER BY u.id`,
    [noticeTitle],
  );
  return rows.map(({ id }) => id);
}

// 1년 동안 접속하지 않은 회원을 휴면으로 바꾼다. 안내한 지 30일이 안 됐으면 바꾸지 않는다.
export async function markDormant(noticeTitle: string): Promise<number> {
  const [result] = await pool.execute<ResultSetHeader>(
    `UPDATE users u SET u.status = 'DORMANT'
      WHERE ${MEMBER} AND ${LAST_ACTIVE} <= NOW() - INTERVAL 1 YEAR
        AND EXISTS (${NOTICE} AND DATE(n.created_at) <= CURDATE() - INTERVAL 30 DAY)`,
    [noticeTitle],
  );
  return result.affectedRows;
}
