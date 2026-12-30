import type { RowDataPacket } from "mysql2";
import { pool } from "../../db.ts";

export type SellingBook = {
  id: number;
  title: string;
  author: string;
  publisher: string;
  coverUrl: string | null;
  category: string | null;
  description: string | null;
  // 지금 살 수 있는 가장 낮은 가격. 배송비는 뺀 금액이다.
  lowestPrice: number;
};

// 지금 살 수 있고 예산에 맞는 도서. 내가 파는 상품은 뺀다. 회원이 쓴 낱말이 많이 든 도서, 평점이 높은 도서 순서이다.
export async function findSellingBooks(userId: number, budget: number, words: string[], limit: number): Promise<SellingBook[]> {
  const likes = words.map((word) => `%${word.replace(/[\\%_]/g, "\\$&")}%`);
  const matched = likes.map(() => "(CONCAT_WS(' ', b.title, b.author, c.name, b.description) LIKE ?)").join(" + ") || "0";
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT b.id, b.title, b.author, b.publisher, b.cover_url AS coverUrl, c.name AS category, b.description, m.lowestPrice
       FROM (SELECT p.book_id, MIN(p.price) AS lowestPrice FROM products p
              WHERE p.status = 'ON_SALE' AND p.price <= ? AND (p.seller_id IS NULL OR p.seller_id <> ?)
              GROUP BY p.book_id) m
       JOIN books b ON b.id = m.book_id
       LEFT JOIN categories c ON c.id = b.category_id
      ORDER BY ${matched} DESC, b.rating_avg DESC, b.review_count DESC, b.id DESC LIMIT ?`,
    [budget, userId, ...likes, limit],
  );
  return rows as SellingBook[];
}
