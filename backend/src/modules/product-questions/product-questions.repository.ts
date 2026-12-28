import type { ResultSetHeader, RowDataPacket } from "mysql2";
import type { PoolConnection } from "mysql2/promise";
import { pool } from "../../db.ts";
import type { Grade } from "../member-products/member-products.repository.ts";

export type AskedProduct = {
  id: number;
  bookId: number;
  title: string;
  coverUrl: string | null;
  grade: Grade;
  price: number;
  shippingFee: number;
  status: "ON_SALE" | "HELD" | "SOLD";
  sellerId: number;
  sellerNickname: string;
};
export type Question = {
  id: number;
  userId: number;
  nickname: string | null; // 탈퇴한 회원이면 null
  question: string;
  answer: string | null;
  createdAt: Date;
  answeredAt: Date | null;
};
export type LockedQuestion = {
  userId: number;
  productId: number;
  sellerId: number;
  title: string;
};

// 숨기거나 삭제한 상품의 질문은 보여주지 않는다. 팔린 뒤에는 질문과 답변을 계속 볼 수 있다.
const VISIBLE = "p.type = 'MEMBER' AND p.status IN ('ON_SALE', 'HELD', 'SOLD')";

export async function findAskedProduct(id: number): Promise<AskedProduct | null> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT p.id, p.book_id AS bookId, b.title, b.cover_url AS coverUrl, p.grade, p.price, p.shipping_fee AS shippingFee,
            p.status, p.seller_id AS sellerId, IF(s.status = 'WITHDRAWN', '탈퇴한 회원', s.nickname) AS sellerNickname
       FROM products p JOIN books b ON b.id = p.book_id JOIN users s ON s.id = p.seller_id
      WHERE p.id = ? AND ${VISIBLE}`,
    [id],
  );
  return (rows[0] as AskedProduct | undefined) ?? null;
}

export async function findQuestions(
  productId: number,
  page: number,
  pageSize: number,
): Promise<{ questions: Question[]; total: number }> {
  const [counts] = await pool.execute<RowDataPacket[]>(
    "SELECT COUNT(*) AS total FROM product_questions WHERE product_id = ?",
    [productId],
  );
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT q.id, q.user_id AS userId, IF(u.status = 'WITHDRAWN', NULL, u.nickname) AS nickname, q.question, q.answer,
            q.created_at AS createdAt, q.answered_at AS answeredAt
       FROM product_questions q JOIN users u ON u.id = q.user_id
      WHERE q.product_id = ? ORDER BY q.id DESC LIMIT ? OFFSET ?`,
    [productId, pageSize, (page - 1) * pageSize],
  );
  return { questions: rows as Question[], total: counts[0]!.total };
}

export async function insertQuestion(
  conn: PoolConnection,
  productId: number,
  userId: number,
  question: string,
): Promise<number> {
  const [result] = await conn.execute<ResultSetHeader>(
    "INSERT INTO product_questions (product_id, user_id, question) VALUES (?, ?, ?)",
    [productId, userId, question],
  );
  return result.insertId;
}

// 답변과 삭제가 동시에 들어와도 하나씩 처리하게 잠근다.
export async function lockQuestion(conn: PoolConnection, id: number): Promise<LockedQuestion | null> {
  const [rows] = await conn.execute<RowDataPacket[]>(
    `SELECT q.user_id AS userId, q.product_id AS productId, p.seller_id AS sellerId, b.title
       FROM product_questions q JOIN products p ON p.id = q.product_id JOIN books b ON b.id = p.book_id
      WHERE q.id = ? AND ${VISIBLE} FOR UPDATE OF q`,
    [id],
  );
  return (rows[0] as LockedQuestion | undefined) ?? null;
}

export async function saveAnswer(conn: PoolConnection, id: number, answer: string): Promise<boolean> {
  const [result] = await conn.execute<ResultSetHeader>(
    "UPDATE product_questions SET answer = ?, answered_at = NOW() WHERE id = ? AND answer IS NULL",
    [answer, id],
  );
  return result.affectedRows === 1;
}

export async function deleteWaitingQuestion(conn: PoolConnection, id: number): Promise<boolean> {
  const [result] = await conn.execute<ResultSetHeader>("DELETE FROM product_questions WHERE id = ? AND answer IS NULL", [id]);
  return result.affectedRows === 1;
}

export async function deleteAnyQuestion(id: number): Promise<boolean> {
  const [result] = await pool.execute<ResultSetHeader>("DELETE FROM product_questions WHERE id = ?", [id]);
  return result.affectedRows === 1;
}
