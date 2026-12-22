import type { RowDataPacket } from "mysql2";
import { pool } from "../../db.ts";

export type BookCard = {
  id: number;
  title: string;
  author: string;
  publisher: string;
  coverUrl: string | null;
  // 새 책을 팔지 않거나 판매 중지했으면 둘 다 null
  newPrice: number | null;
  newStatus: "ON_SALE" | "SOLD_OUT" | null;
  usedLowestPrice: number | null;
};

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

const CARD_COLUMNS = `b.id, b.title, b.author, b.publisher, b.cover_url AS coverUrl,
  n.price AS newPrice, n.status AS newStatus,
  (SELECT MIN(u.price) FROM products u
    WHERE u.book_id = b.id AND u.type <> 'NEW' AND u.status = 'ON_SALE') AS usedLowestPrice`;
// 판매 중지하거나 삭제한 새 책은 보여주지 않는다. 품절은 보여준다.
const VISIBLE_NEW = "n.book_id = b.id AND n.type = 'NEW' AND n.status IN ('ON_SALE', 'SOLD_OUT')";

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
