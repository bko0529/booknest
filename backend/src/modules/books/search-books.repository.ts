import type { RowDataPacket } from "mysql2";
import { pool } from "../../db.ts";
import { type BookCard, CARD_COLUMNS, VISIBLE_NEW } from "./book-card.ts";

export const PRODUCT_TYPES = ["NEW", "BUYBACK", "MEMBER"] as const;
export const GRADES = ["BEST", "GOOD", "FAIR"] as const;
export const SORTS = ["ACCURACY", "SALES", "RATING", "PRICE_ASC", "PRICE_DESC", "PUBLISHED"] as const;

export type SearchOptions = {
  // 띄어쓰기로 나눈 검색어. 모두 들어 있는 도서만 찾는다.
  terms: string[];
  categoryId?: number | undefined;
  minPrice?: number | undefined;
  maxPrice?: number | undefined;
  types: (typeof PRODUCT_TYPES)[number][];
  grades: (typeof GRADES)[number][];
  excludeSoldOut: boolean;
  sort: (typeof SORTS)[number];
};

export type SearchedBook = BookCard & {
  buybackCount: number;
  memberCount: number;
  ratingAvg: number;
  reviewCount: number;
};

type Sql = { text: string; values: unknown[] };

// 검색어에 든 %와 _를 글자 그대로 찾는다.
const escapeLike = (value: string) => value.replace(/[\\%_]/g, "\\$&");
// 띄어쓰기가 달라도 찾을 수 있게 빈칸을 빼고 비교한다.
const noSpace = (column: string) => `REPLACE(${column}, ' ', '')`;

// 도서는 b로 이름 붙여 쓴다. 검색어마다 제목, 저자, 출판사, ISBN 중 하나에 들어 있어야 한다.
export function termConditions(terms: string[]): { conditions: string[]; values: string[] } {
  const likes = terms.map((term) => `%${escapeLike(term)}%`);
  const condition = `(${noSpace("b.title")} LIKE ? OR ${noSpace("b.author")} LIKE ? OR ${noSpace("b.publisher")} LIKE ? OR b.isbn LIKE ?)`;
  return { conditions: likes.map(() => condition), values: likes.flatMap((like) => [like, like, like, like]) };
}

// 조건에 맞는 상품이 하나라도 있는 도서만 남긴다. lowest_price는 그중 지금 살 수 있는 가장 낮은 가격이다.
function matchedBooks(options: SearchOptions): Sql {
  const where = ["(p.status = 'ON_SALE' OR (p.type = 'NEW' AND p.status = 'SOLD_OUT'))"];
  const values: unknown[] = [];
  const add = (condition: string, value: unknown) => {
    where.push(condition);
    values.push(value);
  };
  if (options.excludeSoldOut) where.push("p.status = 'ON_SALE'");
  if (options.minPrice !== undefined) add("p.price >= ?", options.minPrice);
  if (options.maxPrice !== undefined) add("p.price <= ?", options.maxPrice);
  if (options.types.length > 0) add("p.type IN (?)", options.types);
  if (options.grades.length > 0) add("p.grade IN (?)", options.grades);

  const bookWhere = ["TRUE"];
  if (options.categoryId !== undefined) {
    bookWhere.push("b.category_id = ?");
    values.push(options.categoryId);
  }
  const matched = termConditions(options.terms);
  bookWhere.push(...matched.conditions);
  values.push(...matched.values);
  return {
    text: `FROM (SELECT p.book_id, MIN(IF(p.status = 'ON_SALE', p.price, NULL)) AS lowest_price
                   FROM products p WHERE ${where.join(" AND ")} GROUP BY p.book_id) m
           JOIN books b ON b.id = m.book_id
           LEFT JOIN products n ON ${VISIBLE_NEW}
          WHERE ${bookWhere.join(" AND ")}`,
    values,
  };
}

function orderBy({ sort, terms }: SearchOptions): Sql {
  switch (sort) {
    case "ACCURACY": {
      // ISBN이나 제목이 같은 것, 제목이 검색어로 시작하는 것, 제목에 든 것, 나머지 순서
      const query = terms.join("");
      const like = escapeLike(query);
      const title = noSpace("b.title");
      return {
        text: `CASE WHEN b.isbn = ? OR ${title} = ? THEN 0 WHEN ${title} LIKE ? THEN 1 WHEN ${title} LIKE ? THEN 2 ELSE 3 END`,
        values: [query, query, `${like}%`, `%${like}%`],
      };
    }
    case "SALES":
      return {
        text: `(SELECT COALESCE(SUM(i.quantity), 0)
                  FROM order_items i
                  JOIN orders o ON o.id = i.order_id
                  JOIN products s ON s.id = i.product_id
                 WHERE s.book_id = b.id AND o.status = 'PAID' AND i.status NOT IN ('CANCELED', 'REFUNDED')) DESC`,
        values: [],
      };
    case "RATING":
      return { text: "b.rating_avg DESC, b.review_count DESC", values: [] };
    // 살 수 있는 상품이 없는 도서는 두 가격순 모두 마지막에 둔다.
    case "PRICE_ASC":
      return { text: "m.lowest_price IS NULL, m.lowest_price", values: [] };
    case "PRICE_DESC":
      return { text: "m.lowest_price IS NULL, m.lowest_price DESC", values: [] };
    case "PUBLISHED":
      return { text: "b.published_date DESC", values: [] };
  }
}

export async function findBooks(
  options: SearchOptions,
  page: number,
  pageSize: number,
): Promise<{ books: SearchedBook[]; total: number }> {
  const matched = matchedBooks(options);
  const order = orderBy(options);
  const usedCount = (type: string) =>
    `(SELECT COUNT(*) FROM products u WHERE u.book_id = b.id AND u.type = '${type}' AND u.status = 'ON_SALE')`;
  const [[counts], [rows]] = await Promise.all([
    pool.query<RowDataPacket[]>(`SELECT COUNT(*) AS total ${matched.text}`, matched.values),
    pool.query<RowDataPacket[]>(
      `SELECT ${CARD_COLUMNS}, ${usedCount("BUYBACK")} AS buybackCount, ${usedCount("MEMBER")} AS memberCount,
              CAST(b.rating_avg AS DOUBLE) AS ratingAvg, b.review_count AS reviewCount
         ${matched.text}
        ORDER BY ${order.text}, b.id DESC
        LIMIT ? OFFSET ?`,
      [...matched.values, ...order.values, pageSize, (page - 1) * pageSize],
    ),
  ]);
  return { books: rows as SearchedBook[], total: counts[0]?.total ?? 0 };
}
