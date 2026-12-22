import type { RowDataPacket } from "mysql2";
import { pool } from "../../db.ts";
import { type BookCard, CARD_COLUMNS, VISIBLE_NEW } from "./book-card.ts";

export type UsedBookCard = {
  productId: number;
  bookId: number;
  title: string;
  author: string;
  coverUrl: string | null;
  type: "BUYBACK" | "MEMBER";
  grade: "BEST" | "GOOD" | "FAIR";
  price: number;
};

// 최근 30일 동안 결제된 수량이 많은 순서. 새 책과 중고를 합하고 취소와 환불은 뺀다.
export async function findBestsellers(limit: number): Promise<BookCard[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT ${CARD_COLUMNS}
       FROM (SELECT p.book_id, SUM(i.quantity) AS sold
               FROM orders o
               JOIN order_items i ON i.order_id = o.id
               JOIN products p ON p.id = i.product_id
              WHERE o.status = 'PAID' AND o.paid_at >= NOW() - INTERVAL 30 DAY
                AND i.status NOT IN ('CANCELED', 'REFUNDED')
              GROUP BY p.book_id) s
       JOIN books b ON b.id = s.book_id
       LEFT JOIN products n ON ${VISIBLE_NEW}
      WHERE n.id IS NOT NULL
         OR EXISTS (SELECT 1 FROM products u WHERE u.book_id = b.id AND u.type <> 'NEW' AND u.status = 'ON_SALE')
      ORDER BY s.sold DESC, b.id DESC
      LIMIT ?`,
    [limit],
  );
  return rows as BookCard[];
}

// 출간일이 최근인 새 책
export async function findNewReleases(limit: number): Promise<BookCard[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT ${CARD_COLUMNS} FROM books b JOIN products n ON ${VISIBLE_NEW}
      ORDER BY b.published_date DESC, b.id DESC LIMIT ?`,
    [limit],
  );
  return rows as BookCard[];
}

// 최근 등록된 중고 상품. 지금 살 수 있는 것만 보여준다.
export async function findRecentUsedBooks(limit: number): Promise<UsedBookCard[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT p.id AS productId, b.id AS bookId, b.title, b.author, b.cover_url AS coverUrl, p.type, p.grade, p.price
       FROM products p JOIN books b ON b.id = p.book_id
      WHERE p.type IN ('BUYBACK', 'MEMBER') AND p.status = 'ON_SALE'
      ORDER BY p.created_at DESC, p.id DESC LIMIT ?`,
    [limit],
  );
  return rows as UsedBookCard[];
}
