import type { ResultSetHeader, RowDataPacket } from "mysql2";
import type { PoolConnection } from "mysql2/promise";
import { pool } from "../../db.ts";

export type Category = { id: number; name: string };
export type BookDetails = {
  isbn: string;
  title: string;
  author: string;
  publisher: string;
  publishedDate: string | null;
  listPrice: number;
  coverUrl: string | null;
  categoryId: number | null;
  description: string | null;
  toc: string | null;
};

export async function findCategories(): Promise<Category[]> {
  const [rows] = await pool.execute<RowDataPacket[]>("SELECT id, name FROM categories ORDER BY id");
  return rows as Category[];
}

export async function categoryExists(id: number): Promise<boolean> {
  const [rows] = await pool.execute<RowDataPacket[]>("SELECT 1 FROM categories WHERE id = ?", [id]);
  return rows.length > 0;
}

export async function findBookByIsbn(isbn: string): Promise<BookDetails | null> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT isbn, title, author, publisher, DATE_FORMAT(published_date, '%Y-%m-%d') AS publishedDate,
            list_price AS listPrice, cover_url AS coverUrl, category_id AS categoryId, description, toc
       FROM books WHERE isbn = ?`,
    [isbn],
  );
  return (rows[0] as BookDetails | undefined) ?? null;
}

// 삭제하지 않은 새 책 상품이 있는지 본다. 판매 중지나 품절도 등록된 것으로 본다.
export async function isNewBookRegistered(isbn: string): Promise<boolean> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT 1 FROM products p JOIN books b ON b.id = p.book_id
      WHERE b.isbn = ? AND p.type = 'NEW' AND p.status <> 'DELETED'`,
    [isbn],
  );
  return rows.length > 0;
}

// 도서 정보가 이미 있으면 관리자가 확인한 내용으로 바꾼다. 목차를 비워 보내면 기존 목차를 남긴다.
export async function saveBook(conn: PoolConnection, book: BookDetails): Promise<number> {
  const [result] = await conn.execute<ResultSetHeader>(
    `INSERT INTO books
       (isbn, title, author, publisher, published_date, list_price, cover_url, category_id, description, toc)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) AS new
     ON DUPLICATE KEY UPDATE
       id = LAST_INSERT_ID(books.id), title = new.title, author = new.author, publisher = new.publisher,
       published_date = new.published_date, list_price = new.list_price, cover_url = new.cover_url,
       category_id = new.category_id, description = new.description, toc = COALESCE(new.toc, books.toc)`,
    [
      book.isbn,
      book.title,
      book.author,
      book.publisher,
      book.publishedDate,
      book.listPrice,
      book.coverUrl,
      book.categoryId,
      book.description,
      book.toc,
    ],
  );
  return result.insertId;
}

// 처음 보는 도서이면 기본 정보를 저장한다. 이미 있으면 관리자가 확인한 내용일 수 있으므로 바꾸지 않는다.
export async function insertBookIfMissing(conn: PoolConnection, book: Omit<BookDetails, "categoryId" | "description" | "toc">) {
  const [result] = await conn.execute<ResultSetHeader>(
    `INSERT INTO books (isbn, title, author, publisher, published_date, list_price, cover_url)
     VALUES (?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)`,
    [book.isbn, book.title, book.author, book.publisher, book.publishedDate, book.listPrice, book.coverUrl],
  );
  const [rows] = await conn.execute<RowDataPacket[]>(
    "SELECT id, title, list_price AS listPrice FROM books WHERE id = ?",
    [result.insertId],
  );
  return rows[0] as { id: number; title: string; listPrice: number };
}

// 삭제한 새 책 상품이 있으면 되살리고 true를 돌려준다.
export async function restoreNewProduct(
  conn: PoolConnection,
  bookId: number,
  price: number,
  stock: number,
): Promise<boolean> {
  const [result] = await conn.execute<ResultSetHeader>(
    `UPDATE products SET price = ?, stock = ?, status = ?
      WHERE book_id = ? AND type = 'NEW' AND status = 'DELETED'`,
    [price, stock, stock > 0 ? "ON_SALE" : "SOLD_OUT", bookId],
  );
  return result.affectedRows === 1;
}

export async function insertNewProduct(
  conn: PoolConnection,
  bookId: number,
  price: number,
  stock: number,
): Promise<void> {
  await conn.execute("INSERT INTO products (book_id, type, price, stock, status) VALUES (?, 'NEW', ?, ?, ?)", [
    bookId,
    price,
    stock,
    stock > 0 ? "ON_SALE" : "SOLD_OUT",
  ]);
}

// 도서 하나에 새 책 상품을 두 개 만들려고 했는지 확인한다.
export function isDuplicateNewProduct(error: unknown): boolean {
  const { code, sqlMessage } = (error ?? {}) as { code?: string; sqlMessage?: string };
  return code === "ER_DUP_ENTRY" && Boolean(sqlMessage?.includes("uq_new_product"));
}
