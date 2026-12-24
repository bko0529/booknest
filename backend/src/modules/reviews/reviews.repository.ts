import type { ResultSetHeader, RowDataPacket } from "mysql2";
import type { PoolConnection } from "mysql2/promise";
import { pool } from "../../db.ts";

export type ReviewInput = { rating: number; content: string; imageUrls: string[] };
export type Review = ReviewInput & { id: number; nickname: string; createdAt: Date };
export type ReviewState = { id: number; userId: number; imageUrls: string[]; removed: 0 | 1 };

type Connection = Pick<PoolConnection, "execute">;
const COLUMNS = `r.id, r.rating, r.content, IFNULL(r.image_urls, JSON_ARRAY()) AS imageUrls, r.created_at AS createdAt,
  IF(u.status = 'WITHDRAWN', '탈퇴한 회원', u.nickname) AS nickname`;
const toJson = (imageUrls: string[]) => (imageUrls.length > 0 ? JSON.stringify(imageUrls) : null);

// 최근에 등록한 리뷰부터 보여준다. 관리자가 삭제한 리뷰는 보여주지 않는다.
export async function findReviews(
  bookId: number,
  page: number,
  pageSize: number,
): Promise<{ reviews: Review[]; total: number }> {
  const [counts] = await pool.execute<RowDataPacket[]>(
    "SELECT COUNT(*) AS total FROM reviews WHERE book_id = ? AND removed_at IS NULL",
    [bookId],
  );
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT ${COLUMNS} FROM reviews r JOIN users u ON u.id = r.user_id
      WHERE r.book_id = ? AND r.removed_at IS NULL ORDER BY r.id DESC LIMIT ? OFFSET ?`,
    [bookId, pageSize, (page - 1) * pageSize],
  );
  return { reviews: rows as Review[], total: counts[0]!.total };
}

// 관리자가 삭제한 리뷰도 돌려준다. 다시 등록할 수 없다고 알려줘야 하기 때문이다.
export async function findMyReview(
  userId: number,
  bookId: number,
  conn: Connection = pool,
): Promise<(Review & { removed: 0 | 1 }) | null> {
  const [rows] = await conn.execute<RowDataPacket[]>(
    `SELECT ${COLUMNS}, r.removed_at IS NOT NULL AS removed
       FROM reviews r JOIN users u ON u.id = r.user_id WHERE r.user_id = ? AND r.book_id = ?`,
    [userId, bookId],
  );
  return (rows[0] as (Review & { removed: 0 | 1 }) | undefined) ?? null;
}

// 이 도서를 구매확정한 주문 상품. 새 책과 중고를 가리지 않는다. 없으면 null
export async function findConfirmedItem(
  userId: number,
  bookId: number,
  conn: Connection = pool,
): Promise<number | null> {
  const [rows] = await conn.execute<RowDataPacket[]>(
    `SELECT oi.id FROM order_items oi JOIN orders o ON o.id = oi.order_id JOIN products p ON p.id = oi.product_id
      WHERE o.user_id = ? AND p.book_id = ? AND oi.status = 'CONFIRMED' ORDER BY oi.id DESC LIMIT 1`,
    [userId, bookId],
  );
  return rows[0]?.id ?? null;
}

export async function findReviewBookId(id: number): Promise<number | null> {
  const [rows] = await pool.execute<RowDataPacket[]>("SELECT book_id AS bookId FROM reviews WHERE id = ?", [id]);
  return rows[0]?.bookId ?? null;
}

// 같은 도서의 리뷰를 하나씩 처리해서 평균 평점이 어긋나지 않게 한다. 도서가 없으면 false
export async function lockBook(conn: PoolConnection, bookId: number): Promise<boolean> {
  const [rows] = await conn.execute<RowDataPacket[]>("SELECT id FROM books WHERE id = ? FOR UPDATE", [bookId]);
  return rows.length > 0;
}

export async function findReviewState(conn: PoolConnection, id: number): Promise<ReviewState | null> {
  const [rows] = await conn.execute<RowDataPacket[]>(
    `SELECT id, user_id AS userId, IFNULL(image_urls, JSON_ARRAY()) AS imageUrls, removed_at IS NOT NULL AS removed
       FROM reviews WHERE id = ? FOR UPDATE`,
    [id],
  );
  return (rows[0] as ReviewState | undefined) ?? null;
}

export async function insertReview(
  conn: PoolConnection,
  review: ReviewInput & { userId: number; bookId: number; orderItemId: number },
): Promise<number> {
  const [result] = await conn.execute<ResultSetHeader>(
    "INSERT INTO reviews (user_id, book_id, order_item_id, rating, content, image_urls) VALUES (?, ?, ?, ?, ?, ?)",
    [review.userId, review.bookId, review.orderItemId, review.rating, review.content, toJson(review.imageUrls)],
  );
  return result.insertId;
}

export async function updateReview(conn: PoolConnection, id: number, review: ReviewInput): Promise<void> {
  await conn.execute("UPDATE reviews SET rating = ?, content = ?, image_urls = ? WHERE id = ?", [
    review.rating,
    review.content,
    toJson(review.imageUrls),
    id,
  ]);
}

export async function deleteReview(conn: PoolConnection, id: number): Promise<void> {
  await conn.execute("DELETE FROM reviews WHERE id = ?", [id]);
}

// 관리자가 삭제하면 줄을 남겨 회원이 다시 등록하지 못하게 한다.
export async function markReviewRemoved(conn: PoolConnection, id: number): Promise<void> {
  await conn.execute("UPDATE reviews SET removed_at = NOW(), image_urls = NULL WHERE id = ? AND removed_at IS NULL", [id]);
}

// 남아 있는 리뷰로 평균 평점과 리뷰 수를 다시 계산한다. lockBook 다음에 부른다.
export async function refreshBookRating(conn: PoolConnection, bookId: number): Promise<void> {
  await conn.execute(
    `UPDATE books b
       JOIN (SELECT IFNULL(AVG(rating), 0) AS average, COUNT(*) AS total
               FROM reviews WHERE book_id = ? AND removed_at IS NULL) r
        SET b.rating_avg = r.average, b.review_count = r.total
      WHERE b.id = ?`,
    [bookId, bookId],
  );
}
