import type { RowDataPacket } from "mysql2";
import type { PoolConnection } from "mysql2/promise";
import { pool } from "../../db.ts";
import type { BookInfo } from "../../external/book-info.ts";
import { GRADES, termConditions } from "../books/search-books.repository.ts";

export type Grade = (typeof GRADES)[number];
// 등급별 매입가. null인 등급은 매입하지 않는다.
export type GradePrices = Record<Grade, number | null>;

export type PriceRow = { grade: Grade; price: number };
// 가격이 없는 등급은 null로 채운다.
export const toPrices = (rows: PriceRow[]): GradePrices => {
  const priceOf = (grade: Grade) => rows.find((row) => row.grade === grade)?.price ?? null;
  return { BEST: priceOf("BEST"), GOOD: priceOf("GOOD"), FAIR: priceOf("FAIR") };
};

export async function findPrices(isbn: string): Promise<GradePrices> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    "SELECT bp.grade, bp.price FROM buyback_prices bp JOIN books b ON b.id = bp.book_id WHERE b.isbn = ?",
    [isbn],
  );
  return toPrices(rows as PriceRow[]);
}

// 지금 팔고 있는 직매입 중고의 수
export async function countBuybackOnSale(isbn: string): Promise<number> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT COUNT(*) AS count FROM products p JOIN books b ON b.id = p.book_id
      WHERE b.isbn = ? AND p.type = 'BUYBACK' AND p.status = 'ON_SALE'`,
    [isbn],
  );
  return rows[0]!.count;
}

// 가격이 있는 등급은 저장하고, 없는 등급은 지운다.
export async function savePrices(conn: PoolConnection, bookId: number, prices: GradePrices): Promise<void> {
  const saved = GRADES.flatMap((grade) => (prices[grade] === null ? [] : [[bookId, grade, prices[grade]]]));
  const removed = GRADES.filter((grade) => prices[grade] === null);
  if (removed.length > 0) {
    await conn.query("DELETE FROM buyback_prices WHERE book_id = ? AND grade IN (?)", [bookId, removed]);
  }
  if (saved.length > 0) {
    await conn.query(
      "INSERT INTO buyback_prices (book_id, grade, price) VALUES ? AS new ON DUPLICATE KEY UPDATE price = new.price",
      [saved],
    );
  }
}

export type PricedBook = BookInfo & { prices: GradePrices };

// 매입가를 하나라도 설정한 도서. 최근에 바꾼 도서부터 보여준다.
export async function findPricedBooks(
  terms: string[],
  page: number,
  pageSize: number,
): Promise<{ books: PricedBook[]; total: number }> {
  const { conditions, values } = termConditions(terms);
  const from = `FROM (SELECT book_id, MAX(updated_at) AS updatedAt, JSON_ARRAYAGG(JSON_OBJECT('grade', grade, 'price', price)) AS prices
                        FROM buyback_prices GROUP BY book_id) bp
                JOIN books b ON b.id = bp.book_id ${conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : ""}`;
  const [counts] = await pool.query<RowDataPacket[]>(`SELECT COUNT(*) AS total ${from}`, values);
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT b.isbn, b.title, b.author, b.publisher, DATE_FORMAT(b.published_date, '%Y-%m-%d') AS publishedDate,
            b.list_price AS listPrice, b.cover_url AS coverUrl, bp.prices
       ${from} ORDER BY bp.updatedAt DESC, b.id DESC LIMIT ? OFFSET ?`,
    [...values, pageSize, (page - 1) * pageSize],
  );
  return {
    books: rows.map((row) => ({ ...row, prices: toPrices(row.prices) }) as PricedBook),
    total: counts[0]!.total,
  };
}
