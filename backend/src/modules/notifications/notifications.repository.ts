import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { pool } from "../../db.ts";

export type NewNotification = {
  type: "ORDER" | "DELIVERY" | "TRADE" | "BUYBACK" | "SETTLEMENT" | "WISHLIST" | "INQUIRY" | "ACCOUNT";
  title: string;
  content: string;
  linkPath: string | null;
};
export type Notification = NewNotification & { id: number; read: boolean; createdAt: Date };

export async function findNotifications(
  userId: number,
  page: number,
  pageSize: number,
): Promise<{ notifications: Notification[]; total: number; unreadCount: number }> {
  const [counts] = await pool.execute<RowDataPacket[]>(
    "SELECT COUNT(*) AS total, COUNT(*) - COUNT(read_at) AS unreadCount FROM notifications WHERE user_id = ?",
    [userId],
  );
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id, type, title, content, link_path AS linkPath, read_at AS readAt, created_at AS createdAt
       FROM notifications WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`,
    [userId, pageSize, (page - 1) * pageSize],
  );
  return {
    notifications: rows.map(({ readAt, ...row }) => ({ ...row, read: readAt !== null }) as Notification),
    total: counts[0]!.total,
    unreadCount: counts[0]!.unreadCount,
  };
}

export async function countUnread(userId: number): Promise<number> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    "SELECT COUNT(*) AS unreadCount FROM notifications WHERE user_id = ? AND read_at IS NULL",
    [userId],
  );
  return rows[0]!.unreadCount;
}

// 이미 읽은 알림이면 처음 읽은 시각을 그대로 둔다. 내 알림이 아니면 false.
export async function markRead(userId: number, id: number): Promise<boolean> {
  const [result] = await pool.execute<ResultSetHeader>(
    "UPDATE notifications SET read_at = COALESCE(read_at, NOW()) WHERE id = ? AND user_id = ?",
    [id, userId],
  );
  return result.affectedRows === 1;
}

export async function markAllRead(userId: number): Promise<void> {
  await pool.execute("UPDATE notifications SET read_at = NOW() WHERE user_id = ? AND read_at IS NULL", [userId]);
}

// 탈퇴한 회원은 뺀다.
export async function findRecipients(userIds: number[]): Promise<{ id: number; email: string }[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT id, email FROM users WHERE id IN (?) AND status <> 'WITHDRAWN' ORDER BY id",
    [userIds],
  );
  return rows as { id: number; email: string }[];
}

export async function insertNotifications(
  userIds: number[],
  { type, title, content, linkPath }: NewNotification,
): Promise<void> {
  await pool.query("INSERT INTO notifications (user_id, type, title, content, link_path) VALUES ?", [
    userIds.map((userId) => [userId, type, title, content, linkPath]),
  ]);
}

export async function deleteOldNotifications(): Promise<number> {
  const [result] = await pool.execute<ResultSetHeader>(
    "DELETE FROM notifications WHERE created_at <= NOW() - INTERVAL 90 DAY",
  );
  return result.affectedRows;
}
