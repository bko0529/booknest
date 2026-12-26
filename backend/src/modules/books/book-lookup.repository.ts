import type { RowDataPacket } from "mysql2";
import { pool } from "../../db.ts";
import type { BookInfo } from "../../external/book-info.ts";
import { termConditions } from "./search-books.repository.ts";

// 북네스트에 저장된 모든 도서에서 찾는다. 제목이 짧은 것부터 보여준다.
export async function findBooksByTerms(terms: string[], limit: number): Promise<BookInfo[]> {
  const { conditions, values } = termConditions(terms);
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT b.isbn, b.title, b.author, b.publisher, DATE_FORMAT(b.published_date, '%Y-%m-%d') AS publishedDate,
            b.list_price AS listPrice, b.cover_url AS coverUrl
       FROM books b WHERE ${conditions.join(" AND ")}
      ORDER BY CHAR_LENGTH(b.title), b.title, b.id LIMIT ?`,
    [...values, limit],
  );
  return rows as BookInfo[];
}
