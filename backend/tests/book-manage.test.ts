import bcrypt from "bcrypt";
import type { ResultSetHeader, RowDataPacket } from "mysql2";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.ts";
import { pool, withTransaction } from "../src/db.ts";
import { insertUser } from "../src/modules/users/users.repository.ts";
import { clearDb } from "./clear-db.ts";

const password = "Test1234!";
const passwordHash = await bcrypt.hash(password, 4);
let adminId: number;
let cookie: string;

async function rows(sql: string, values: unknown[] = []): Promise<RowDataPacket[]> {
  const [result] = await pool.query<RowDataPacket[]>(sql, values);
  return result;
}

async function insert(table: string, values: object): Promise<number> {
  const [result] = await pool.query<ResultSetHeader>(`INSERT INTO ${table} SET ?`, [values]);
  return result.insertId;
}

let isbnCount = 0;
async function addBook(changes: { title?: string; stock?: number; status?: string } = {}): Promise<number> {
  const { title = "골목길 경제학", stock = 10, status = "ON_SALE" } = changes;
  const isbn = `97889${String(++isbnCount).padStart(8, "0")}`;
  const id = await insert("books", { isbn, title, author: "오지훈", publisher: "모의출판", list_price: 19000 });
  await insert("products", { book_id: id, type: "NEW", price: 18000, stock, status });
  return id;
}

async function addOrder(bookId: number, order: string, delivery: string, item = "ORDERED"): Promise<void> {
  const [product] = await rows("SELECT id FROM products WHERE book_id = ?", [bookId]);
  const orderId = await insert("orders", {
    order_no: `T${bookId}`, user_id: adminId, status: order, items_amount: 18000, pay_amount: 18000,
    recipient: "김독서", recipient_phone: "01012345678", zipcode: "00000", address: "주소", expires_at: new Date(),
  });
  const deliveryId = await insert("deliveries", { order_id: orderId, status: delivery });
  await insert("order_items", {
    order_id: orderId, delivery_id: deliveryId, product_id: product!.id, unit_price: 18000, status: item,
  });
}

const api = (method: "get" | "post" | "patch" | "delete", path = "") =>
  request(app)[method](`/api/admin/books${path}`).set("Cookie", cookie);
const statusOf = async (id: number) => (await rows("SELECT status FROM products WHERE book_id = ?", [id]))[0]?.status;

beforeEach(async () => {
  await clearDb();
  adminId = await withTransaction((conn) =>
    insertUser(conn, {
      email: "admin@example.com", passwordHash, name: "김관리", nickname: "관리자", phone: "01011112222",
      birthDate: "2000-01-02", role: "ADMIN", pointBalance: 0,
    }),
  );
  const res = await request(app).post("/api/auth/login").send({ email: "admin@example.com", password });
  cookie = res.headers["set-cookie"]![0]!.split(";")[0]!;
});

afterAll(() => pool.end());

describe("관리자 도서 목록 (FR-MF-02)", () => {
  it("삭제한 새 책과 새 책이 없는 도서는 빼고 최근 등록 순으로 보여준다", async () => {
    const first = await addBook({ title: "첫 책" });
    const second = await addBook({ title: "둘째 책", status: "STOPPED" });
    await addBook({ status: "DELETED" });
    await insert("books", { isbn: "9780000000000", title: "정보만", author: "a", publisher: "b", list_price: 1000 });
    const res = await api("get");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ total: 2, page: 1, pageSize: 20 });
    expect(res.body.books.map((book: { id: number }) => book.id)).toEqual([second, first]);
    expect(res.body.books[1]).toMatchObject({ title: "첫 책", price: 18000, listPrice: 19000, stock: 10, status: "ON_SALE" });
  });

  it("제목, 저자, 출판사, ISBN으로 찾고 특수문자는 글자 그대로 찾는다", async () => {
    await addBook({ title: "할인 100% 비법" });
    await addBook({ title: "다른 책" });
    const total = async (query: string) => (await api("get").query({ query })).body.total;
    expect(await total("비법")).toBe(1);
    expect(await total("오지훈")).toBe(2);
    expect(await total("모의출판")).toBe(2);
    expect(await total("97889")).toBe(2);
    expect(await total("100%")).toBe(1);
    expect(await total("%")).toBe(1);
    expect(await total("_")).toBe(0);
    expect(await total("' OR 1=1 --")).toBe(0);
  });

  it("20권씩 나눈다", async () => {
    for (let i = 0; i < 21; i++) await addBook();
    expect((await api("get")).body.books).toHaveLength(20);
    const second = await api("get").query({ page: 2 });
    expect(second.body.books).toHaveLength(1);
    expect(second.body.total).toBe(21);
    expect((await api("get").query({ page: "abc" })).body.page).toBe(1);
  });
});

describe("판매 중지와 해제 (FR-MF-03)", () => {
  const change = (bookIds: unknown, status: string) => api("patch", "/status").send({ bookIds, status });

  it("여러 도서를 한 번에 판매 중지하고, 풀면 재고에 따라 상태가 정해진다", async () => {
    const inStock = await addBook();
    const soldOut = await addBook({ stock: 0, status: "SOLD_OUT" });
    const other = await addBook();
    expect((await change([inStock, soldOut], "STOPPED")).body).toEqual({ changed: 2 });
    expect(await statusOf(inStock)).toBe("STOPPED");
    expect(await statusOf(soldOut)).toBe("STOPPED");
    expect(await statusOf(other)).toBe("ON_SALE");
    expect((await change([inStock, soldOut, other], "ON_SALE")).body).toEqual({ changed: 2 });
    expect(await statusOf(inStock)).toBe("ON_SALE");
    expect(await statusOf(soldOut)).toBe("SOLD_OUT");
  });

  it("바꿀 도서가 없으면 409, 고르지 않으면 400을 돌려준다", async () => {
    const id = await addBook({ status: "STOPPED" });
    const deleted = await addBook({ status: "DELETED" });
    expect((await change([id], "STOPPED")).status).toBe(409);
    expect((await change([deleted], "ON_SALE")).status).toBe(409);
    expect(await statusOf(deleted)).toBe("DELETED");
    for (const bad of [[], undefined, ["1"], [0]]) expect((await change(bad, "STOPPED")).status).toBe(400);
    expect((await change([id], "DELETED")).status).toBe(400);
  });
});

describe("도서 삭제 (FR-MF-03)", () => {
  const remove = (...bookIds: number[]) => api("delete").send({ bookIds });

  it("새 책 상품만 삭제하고 도서 정보는 남긴다", async () => {
    const ids = [await addBook(), await addBook({ status: "STOPPED" })];
    expect((await remove(...ids)).body).toEqual({ deleted: 2 });
    expect(await rows("SELECT id FROM books")).toHaveLength(2);
    expect(await statusOf(ids[0]!)).toBe("DELETED");
    expect((await api("get")).body.total).toBe(0);
    expect((await remove(...ids)).status).toBe(404);
  });

  it.each([
    ["PENDING", "READY"],
    ["PAID", "READY"],
    ["PAID", "PREPARING"],
    ["PAID", "SHIPPED"],
    ["PAID", "SHIPPING"],
  ])("주문 %s, 배송 %s이면 고른 도서를 모두 그대로 둔다", async (order, delivery) => {
    const free = await addBook();
    const busy = await addBook({ title: "주문 있는 책" });
    await addOrder(busy, order, delivery);
    const res = await remove(free, busy);
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("BOOK_HAS_ORDERS");
    expect(res.body.message).toContain("주문 있는 책");
    expect(res.body.message).toContain("판매 중지");
    expect(await statusOf(free)).toBe("ON_SALE");
  });

  it.each([
    ["PAID", "DELIVERED", "ORDERED"],
    ["PAID", "CANCELED", "CANCELED"],
    ["PAID", "READY", "CANCELED"],
    ["FAILED", "READY", "ORDERED"],
  ])("주문 %s, 배송 %s, 상품 %s이면 삭제한다", async (order, delivery, item) => {
    const id = await addBook();
    await addOrder(id, order, delivery, item);
    expect((await remove(id)).status).toBe(200);
  });
});

describe("도서 정보 수정 (FR-MF-04)", () => {
  const changes = { price: 17100, coverUrl: "/covers/sample.svg", description: "새 소개", toc: "새 목차" };

  it("판매가, 표지, 책 소개, 목차만 바꾼다", async () => {
    const id = await addBook();
    const res = await api("patch", `/${id}`).send({ ...changes, title: "바뀐 제목", stock: 999, listPrice: 1 });
    expect(res.status).toBe(204);
    expect((await api("get", `/${id}`)).body).toMatchObject({
      ...changes, title: "골목길 경제학", stock: 10, listPrice: 19000, status: "ON_SALE",
    });
    // 같은 내용으로 다시 저장해도 성공한다.
    expect((await api("patch", `/${id}`).send(changes)).status).toBe(204);
    expect((await api("patch", `/${id}`).send({ ...changes, toc: "" })).status).toBe(204);
    expect((await api("get", `/${id}`)).body.toc).toBeNull();
  });

  it.each([
    [17099, 400],
    [17100, 204],
    [19000, 204],
    [19001, 400],
  ])("정가 19,000원 도서의 판매가를 %i원으로 바꾸면 %i", async (price, status) => {
    const id = await addBook();
    expect((await api("patch", `/${id}`).send({ ...changes, price })).status).toBe(status);
    expect((await api("get", `/${id}`)).body.price).toBe(status === 204 ? price : 18000);
  });

  it("빈 값과 없는 도서를 거절한다", async () => {
    const id = await addBook();
    const deleted = await addBook({ status: "DELETED" });
    expect((await api("patch", `/${id}`).send({ ...changes, description: " " })).status).toBe(400);
    expect((await api("patch", "/abc").send(changes)).status).toBe(400);
    expect((await api("patch", `/${deleted}`).send(changes)).status).toBe(404);
    expect((await api("get", `/${deleted}`)).status).toBe(404);
  });
});

describe("입고 (FR-MF-05)", () => {
  const restock = (id: number, quantity: unknown) => api("post", `/${id}/restocks`).send({ quantity });

  it.each([
    ["ON_SALE", 3, "ON_SALE"],
    ["SOLD_OUT", 0, "ON_SALE"],
    ["STOPPED", 0, "STOPPED"],
  ])("%s, 재고 %i권에 7권을 넣으면 %s가 된다", async (status, stock, expected) => {
    const id = await addBook({ status, stock });
    const other = await addBook({ status: "SOLD_OUT", stock: 0 });
    const res = await restock(id, 7);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ stock: stock + 7, status: expected });
    expect(await statusOf(other)).toBe("SOLD_OUT");
  });

  it("동시에 10번 입고해도 모두 더해진다", async () => {
    const id = await addBook({ status: "SOLD_OUT", stock: 0 });
    await Promise.all(Array.from({ length: 10 }, () => restock(id, 2)));
    expect((await api("get", `/${id}`)).body).toMatchObject({ stock: 20, status: "ON_SALE" });
  });

  it("잘못된 수량과 없는 도서를 거절한다", async () => {
    const id = await addBook();
    for (const bad of [0, -1, 1.5, "3", undefined, 1_000_001]) expect((await restock(id, bad)).status).toBe(400);
    expect((await restock(await addBook({ status: "DELETED" }), 1)).status).toBe(404);
    expect((await api("get", `/${id}`)).body.stock).toBe(10);
  });

  it("재고 한도인 1,000,000권까지만 받는다", async () => {
    const id = await addBook({ stock: 999_999 });
    expect((await restock(id, 2)).body.code).toBe("STOCK_LIMIT_EXCEEDED");
    expect((await restock(id, 1)).body.stock).toBe(1_000_000);
  });
});

describe("재고 상태 (FR-MF-06)", () => {
  it("5권 이하이면 재고 부족으로 표시하고, 품절과 재고 부족만 골라 본다", async () => {
    const soldOut = await addBook({ title: "품절 책", stock: 0, status: "SOLD_OUT" });
    const five = await addBook({ title: "다섯 권", stock: 5 });
    const six = await addBook({ title: "여섯 권", stock: 6 });
    const list = async (params: object) => {
      const { body } = await api("get").query(params);
      expect(body.total).toBe(body.books.length);
      return body.books.map((book: { id: number }) => book.id);
    };
    const all = (await api("get")).body.books;
    expect(all.map((book: { lowStock: boolean }) => book.lowStock)).toEqual([false, true, true]);
    expect(await list({ stock: "SOLD_OUT" })).toEqual([soldOut]);
    expect(await list({ stock: "LOW" })).toEqual([five, soldOut]);
    expect(await list({ stock: "LOW", query: "다섯" })).toEqual([five]);
    expect(await list({ stock: "LOW", query: "여섯" })).toEqual([]);
    expect(await list({ stock: "이상한 값" })).toEqual([six, five, soldOut]);
  });
});

it("관리자가 아니면 모두 거절한다", async () => {
  await pool.query("UPDATE users SET role = 'USER'");
  const id = await addBook();
  const responses = await Promise.all([
    api("get"), api("get", `/${id}`), api("patch", `/${id}`), api("patch", "/status"), api("delete"),
    api("post", `/${id}/restocks`),
  ]);
  expect(responses.map((res) => res.status)).toEqual([403, 403, 403, 403, 403, 403]);
});
