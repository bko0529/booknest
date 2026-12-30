import type { ResultSetHeader, RowDataPacket } from "mysql2";
import type { PoolConnection } from "mysql2/promise";
import { pool } from "../../db.ts";

// 관리자가 다루는 새 책. 삭제한 새 책은 어디에도 나오지 않는다.
export type NewBookStatus = "ON_SALE" | "SOLD_OUT" | "STOPPED";
export type AdminBook = {
  id: number;
  isbn: string;
  title: string;
  author: string;
  publisher: string;
  coverUrl: string | null;
  listPrice: number;
  price: number;
  stock: number;
  status: NewBookStatus;
};
export type AdminBookDetails = AdminBook & { description: string | null; toc: string | null };

const COLUMNS = `b.id, b.isbn, b.title, b.author, b.publisher, b.cover_url AS coverUrl,
  b.list_price AS listPrice, p.price, p.stock, p.status`;
const NEW_BOOKS = "FROM books b JOIN products p ON p.book_id = b.id AND p.type = 'NEW' AND p.status <> 'DELETED'";

export type StockFilter = { status?: NewBookStatus; maxStock?: number };

export async function findNewBooks(
  query: string,
  filter: StockFilter,
  page: number,
  pageSize: number,
): Promise<{ books: AdminBook[]; total: number }> {
  // 검색어에 든 %와 _를 글자 그대로 찾는다.
  const like = `%${query.replace(/[\\%_]/g, "\\$&")}%`;
  let where = "WHERE (b.title LIKE ? OR b.author LIKE ? OR b.publisher LIKE ? OR b.isbn LIKE ?)";
  const values: (string | number)[] = [like, like, like, like];
  if (filter.status !== undefined) {
    where += " AND p.status = ?";
    values.push(filter.status);
  }
  if (filter.maxStock !== undefined) {
    where += " AND p.stock <= ?";
    values.push(filter.maxStock);
  }
  const [counts] = await pool.query<RowDataPacket[]>(`SELECT COUNT(*) AS total ${NEW_BOOKS} ${where}`, values);
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT ${COLUMNS} ${NEW_BOOKS} ${where} ORDER BY b.id DESC LIMIT ? OFFSET ?`,
    [...values, pageSize, (page - 1) * pageSize],
  );
  return { books: rows as AdminBook[], total: counts[0]?.total ?? 0 };
}

export async function findNewBook(bookId: number): Promise<AdminBookDetails | null> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT ${COLUMNS}, b.description, b.toc ${NEW_BOOKS} WHERE b.id = ?`,
    [bookId],
  );
  return (rows[0] as AdminBookDetails | undefined) ?? null;
}

export async function stopSelling(bookIds: number[]): Promise<number> {
  const [result] = await pool.query<ResultSetHeader>(
    `UPDATE products SET status = 'STOPPED'
      WHERE book_id IN (?) AND type = 'NEW' AND status IN ('ON_SALE', 'SOLD_OUT')`,
    [bookIds],
  );
  return result.affectedRows;
}

// 판매 중지를 풀면 재고에 따라 판매중이나 품절이 된다.
export async function resumeSelling(bookIds: number[]): Promise<number> {
  const [result] = await pool.query<ResultSetHeader>(
    `UPDATE products SET status = IF(stock > 0, 'ON_SALE', 'SOLD_OUT')
      WHERE book_id IN (?) AND type = 'NEW' AND status = 'STOPPED'`,
    [bookIds],
  );
  return result.affectedRows;
}

// 삭제하는 동안 새 주문이 들어오지 못하게 상품을 잠근다.
export async function lockNewProducts(conn: PoolConnection, bookIds: number[]): Promise<number[]> {
  const [rows] = await conn.query<RowDataPacket[]>(
    `SELECT id FROM products WHERE book_id IN (?) AND type = 'NEW' AND status <> 'DELETED' ORDER BY id FOR UPDATE`,
    [bookIds],
  );
  return rows.map((row) => row.id);
}

// 결제 중이거나 배송이 끝나지 않은 주문이 있는 도서의 제목
export async function findTitlesInProgress(conn: PoolConnection, productIds: number[]): Promise<string[]> {
  const [rows] = await conn.query<RowDataPacket[]>(
    `SELECT DISTINCT b.id, b.title
       FROM order_items i
       JOIN orders o ON o.id = i.order_id
       JOIN deliveries d ON d.id = i.delivery_id
       JOIN products p ON p.id = i.product_id
       JOIN books b ON b.id = p.book_id
      WHERE i.product_id IN (?) AND i.status NOT IN ('CANCELED', 'REFUNDED')
        AND o.status IN ('PENDING', 'PAID') AND d.status IN ('READY', 'PREPARING', 'SHIPPED', 'SHIPPING')
      ORDER BY b.id`,
    [productIds],
  );
  return rows.map((row) => row.title);
}

export async function markDeleted(conn: PoolConnection, productIds: number[]): Promise<void> {
  await conn.query("UPDATE products SET status = 'DELETED' WHERE id IN (?) AND status <> 'DELETED'", [productIds]);
}

export type BookChanges = { price: number; coverUrl: string; description: string; toc: string | null };

// 도서와 새 책 상품을 함께 바꾼다. 확인한 정가가 그대로이고 삭제되지 않았을 때만 바꾼다.
export async function updateNewBook(
  conn: PoolConnection,
  bookId: number,
  listPrice: number,
  changes: BookChanges,
): Promise<boolean> {
  const [result] = await conn.execute<ResultSetHeader>(
    `UPDATE books b JOIN products p ON p.book_id = b.id AND p.type = 'NEW'
        SET p.price = ?, b.cover_url = ?, b.description = ?, b.toc = ?
      WHERE b.id = ? AND b.list_price = ? AND p.status <> 'DELETED'`,
    [changes.price, changes.coverUrl, changes.description, changes.toc, bookId, listPrice],
  );
  return result.affectedRows > 0;
}

// 입고하거나 수정하는 동안 상태와 가격이 바뀌지 않게 새 책 상품을 잠근다.
export async function lockNewProduct(
  conn: PoolConnection,
  bookId: number,
): Promise<{ status: string; price: number } | null> {
  const [rows] = await conn.execute<RowDataPacket[]>(
    "SELECT status, price FROM products WHERE book_id = ? AND type = 'NEW' FOR UPDATE",
    [bookId],
  );
  return (rows[0] as { status: string; price: number } | undefined) ?? null;
}

// 재고를 읽고 다시 쓰지 않고 한 SQL로 더해서, 동시에 입고하거나 주문해도 수량이 틀어지지 않는다.
// 품절이면 판매중으로 바꾸고, 판매 중지한 책은 재고만 늘린다.
export async function addStock(
  conn: PoolConnection,
  bookId: number,
  quantity: number,
  maxStock: number,
): Promise<boolean> {
  const [result] = await conn.execute<ResultSetHeader>(
    `UPDATE products SET stock = stock + ?, status = IF(status = 'SOLD_OUT', 'ON_SALE', status)
      WHERE book_id = ? AND type = 'NEW' AND status <> 'DELETED' AND stock + ? <= ?`,
    [quantity, bookId, quantity, maxStock],
  );
  return result.affectedRows > 0;
}
