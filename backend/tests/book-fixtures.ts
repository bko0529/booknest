import type { ResultSetHeader } from "mysql2";
import { pool, withTransaction } from "../src/db.ts";
import { insertUser } from "../src/modules/users/users.repository.ts";
import { clearDb } from "./clear-db.ts";

// 도서, 상품, 주문을 만드는 테스트용 함수
let userId: number;
let count = 0;

export async function insert(table: string, values: object): Promise<number> {
  const [result] = await pool.query<ResultSetHeader>(`INSERT INTO ${table} SET ?`, [values]);
  return result.insertId;
}

// DB를 비우고, 판매자와 구매자로 쓸 회원 한 명을 만든다.
export async function resetDb(): Promise<void> {
  await clearDb();
  userId = await withTransaction((conn) =>
    insertUser(conn, {
      email: "reader@example.com", passwordHash: "x", name: "김독서", nickname: "독서왕", phone: "01012345678",
      birthDate: "2000-01-02", role: "USER", pointBalance: 0,
    }),
  );
}

export const addBook = (title: string, changes: object = {}) =>
  insert("books", {
    isbn: `97889${String(++count).padStart(8, "0")}`,
    title, author: "저자", publisher: "출판사", published_date: "2024-01-01", list_price: 20000, ...changes,
  });

export const addNew = (bookId: number, status = "ON_SALE", price = 18000) =>
  insert("products", { book_id: bookId, type: "NEW", price, stock: status === "SOLD_OUT" ? 0 : 10, status });

export const addMemberBook = (bookId: number, changes: object = {}) =>
  insert("products", {
    book_id: bookId, type: "MEMBER", price: 9000, grade: "GOOD", seller_id: userId, shipping_fee: 3000, ...changes,
  });

// 매입 신청 없이 직매입 중고 상품만 만든다.
export async function addBuybackBook(bookId: number, changes: object = {}): Promise<number> {
  const conn = await pool.getConnection();
  try {
    await conn.query("SET FOREIGN_KEY_CHECKS = 0");
    const [result] = await conn.query<ResultSetHeader>("INSERT INTO products SET ?", [
      { book_id: bookId, type: "BUYBACK", price: 10000, grade: "GOOD", buyback_item_id: ++count, ...changes },
    ]);
    return result.insertId;
  } finally {
    await conn.query("SET FOREIGN_KEY_CHECKS = 1");
    conn.release();
  }
}

export async function sell(
  productId: number,
  quantity: number,
  { order = "PAID", item = "ORDERED", paidAgo = "0 DAY" } = {},
): Promise<void> {
  const orderId = await insert("orders", {
    order_no: `T${++count}`, user_id: userId, status: order, items_amount: 1000, pay_amount: 1000,
    recipient: "김독서", recipient_phone: "01012345678", zipcode: "00000", address: "주소", expires_at: new Date(),
  });
  if (order === "PAID") await pool.query(`UPDATE orders SET paid_at = NOW() - INTERVAL ${paidAgo} WHERE id = ?`, [orderId]);
  const deliveryId = await insert("deliveries", { order_id: orderId });
  await insert("order_items", {
    order_id: orderId, delivery_id: deliveryId, product_id: productId, quantity, unit_price: 1000, status: item,
  });
}
