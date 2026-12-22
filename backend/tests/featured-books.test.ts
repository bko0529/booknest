import type { ResultSetHeader } from "mysql2";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.ts";
import { pool, withTransaction } from "../src/db.ts";
import { insertUser } from "../src/modules/users/users.repository.ts";
import { clearDb } from "./clear-db.ts";

let userId: number;
let count = 0;

async function insert(table: string, values: object): Promise<number> {
  const [result] = await pool.query<ResultSetHeader>(`INSERT INTO ${table} SET ?`, [values]);
  return result.insertId;
}

const addBook = (title: string, published: string | null = "2024-01-01") =>
  insert("books", {
    isbn: `97889${String(++count).padStart(8, "0")}`,
    title, author: "저자", publisher: "출판사", published_date: published, list_price: 20000,
  });

const addNew = (bookId: number, status = "ON_SALE") =>
  insert("products", { book_id: bookId, type: "NEW", price: 18000, stock: status === "SOLD_OUT" ? 0 : 10, status });

const addMemberBook = (bookId: number, changes: object = {}) =>
  insert("products", {
    book_id: bookId, type: "MEMBER", price: 9000, grade: "GOOD", seller_id: userId, shipping_fee: 3000, ...changes,
  });

async function sell(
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

async function featured() {
  const res = await request(app).get("/api/books/featured");
  expect(res.status).toBe(200);
  return res.body;
}
const titles = (books: { title: string }[]) => books.map((book) => book.title);

beforeEach(async () => {
  await clearDb();
  userId = await withTransaction((conn) =>
    insertUser(conn, {
      email: "reader@example.com", passwordHash: "x", name: "김독서", nickname: "독서왕", phone: "01012345678",
      birthDate: "2000-01-02", role: "USER", pointBalance: 0,
    }),
  );
});

afterAll(() => pool.end());

describe("메인 화면 (FR-SC-01)", () => {
  it("도서가 없으면 빈 목록을 돌려준다", async () => {
    expect(await featured()).toEqual({ bestsellers: [], newReleases: [], usedBooks: [] });
  });

  it("새 책과 중고의 판매 수량을 합해 많이 팔린 순서로 보여준다", async () => {
    const [a, b, c] = [await addBook("합계 5"), await addBook("새 책 4"), await addBook("안 팔림")];
    const [newA, newB] = [await addNew(a), await addNew(b)];
    await addNew(c);
    await sell(newA, 3);
    await sell(newA, 1);
    await sell(await addMemberBook(a, { status: "SOLD" }), 1);
    await sell(newB, 4);
    const { bestsellers } = await featured();
    expect(titles(bestsellers)).toEqual(["합계 5", "새 책 4"]);
    expect(bestsellers[0]).toEqual({
      id: a, title: "합계 5", author: "저자", publisher: "출판사", coverUrl: null,
      newPrice: 18000, newStatus: "ON_SALE", usedLowestPrice: null,
    });
  });

  it("결제되지 않은 주문, 취소, 환불, 30일이 지난 판매는 세지 않는다", async () => {
    const cases = [
      { order: "PENDING" }, { order: "FAILED" }, { item: "CANCELED" }, { item: "REFUNDED" },
      { paidAgo: "721 HOUR" },
    ];
    for (const options of cases) await sell(await addNew(await addBook("제외")), 9, options);
    await sell(await addNew(await addBook("29일 전")), 1, { paidAgo: "719 HOUR" });
    await sell(await addNew(await addBook("반품 요청 중")), 2, { item: "RETURN_REQUESTED" });
    expect(titles((await featured()).bestsellers)).toEqual(["반품 요청 중", "29일 전"]);
  });

  it("새 책이 판매 중지되면 판매 중인 중고가 있을 때만 베스트셀러에 남고 새 책 가격은 숨긴다", async () => {
    const [hidden, used] = [await addBook("모두 중지"), await addBook("중고만")];
    await sell(await addNew(hidden, "STOPPED"), 5);
    await addMemberBook(hidden, { status: "SOLD" });
    await sell(await addNew(used, "STOPPED"), 1);
    await addMemberBook(used, { price: 8000 });
    await addMemberBook(used, { price: 7000 });
    await addMemberBook(used, { price: 1000, status: "SOLD" });
    const { bestsellers } = await featured();
    expect(titles(bestsellers)).toEqual(["중고만"]);
    expect(bestsellers[0]).toMatchObject({ newPrice: null, newStatus: null, usedLowestPrice: 7000 });
  });

  it("신간은 출간일이 최근인 순서이고, 품절은 보여주고 판매 중지와 삭제는 뺀다", async () => {
    await addNew(await addBook("날짜 없음", null));
    await addNew(await addBook("2023년", "2023-05-01"));
    await addNew(await addBook("2025년 품절", "2025-05-01"), "SOLD_OUT");
    await addNew(await addBook("2024년", "2024-05-01"));
    await addNew(await addBook("중지", "2026-01-01"), "STOPPED");
    await addNew(await addBook("삭제", "2026-01-01"), "DELETED");
    await addMemberBook(await addBook("중고만", "2026-01-01"));
    const { newReleases } = await featured();
    expect(titles(newReleases)).toEqual(["2025년 품절", "2024년", "2023년", "날짜 없음"]);
    expect(newReleases[0].newStatus).toBe("SOLD_OUT");
  });

  it("최근 등록된 중고 상품 중 판매 중인 것만 보여준다", async () => {
    const bookId = await addBook("중고 책");
    await addNew(bookId);
    const old = await addMemberBook(bookId, { created_at: "2024-01-01 00:00:00" });
    const recent = await addMemberBook(bookId, { price: 5000, grade: "BEST" });
    for (const status of ["SOLD", "HELD", "DELETED"]) await addMemberBook(bookId, { status });
    await addMemberBook(bookId, { status: "HIDDEN", hidden_reason: "신고" });
    const { usedBooks } = await featured();
    expect(usedBooks.map((book: { productId: number }) => book.productId)).toEqual([recent, old]);
    expect(usedBooks[0]).toEqual({
      productId: recent, bookId, title: "중고 책", author: "저자", coverUrl: null, type: "MEMBER", grade: "BEST", price: 5000,
    });
  });

  it("각각 10권까지만 보여준다", async () => {
    for (let i = 0; i < 11; i++) {
      const bookId = await addBook(`책 ${i}`);
      await sell(await addNew(bookId), 1);
      await addMemberBook(bookId);
    }
    const { bestsellers, newReleases, usedBooks } = await featured();
    expect([bestsellers.length, newReleases.length, usedBooks.length]).toEqual([10, 10, 10]);
  });
});
