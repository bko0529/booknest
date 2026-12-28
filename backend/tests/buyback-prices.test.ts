import bcrypt from "bcrypt";
import type { RowDataPacket } from "mysql2";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.ts";
import { pool, withTransaction } from "../src/db.ts";
import { insertUser } from "../src/modules/users/users.repository.ts";
import { addBook, addBuybackBook, addMemberBook, resetDb } from "./book-fixtures.ts";

const password = "Test1234!";
const passwordHash = await bcrypt.hash(password, 4);
const ISBN = "9788900000077";
// 모의 도서 정보 API에만 있는 책. 정가 16,800원
const NEW_ISBN = "9788900000015";
const none = { BEST: null, GOOD: null, FAIR: null };

let count = 0;
let member: string;
let admin: string;
let book: number;

const rows = async (sql: string) => (await pool.query<RowDataPacket[]>(sql))[0];
const get = (path: string, who = admin) => request(app).get(path).set("Cookie", who);
const quote = async (isbn = ISBN) => (await get(`/api/buyback-quotes?isbn=${isbn}`, member)).body;
const put = (prices: object, isbn = ISBN, who = admin) =>
  request(app).put(`/api/admin/buyback-prices/${isbn}`).set("Cookie", who).send(prices);
const list = async (query = "", page = 1) => (await get(`/api/admin/buyback-prices?${new URLSearchParams({ query, page: `${page}` })}`)).body;

async function join(role: "USER" | "ADMIN"): Promise<string> {
  const n = ++count;
  const email = `buyback${n}@example.com`;
  await withTransaction((conn) =>
    insertUser(conn, {
      email, passwordHash, name: "김회원", nickname: `매입${n}`, phone: `0108${String(n).padStart(7, "0")}`,
      birthDate: "2000-01-02", role, pointBalance: 0,
    }),
  );
  const res = await request(app).post("/api/auth/login").send({ email, password });
  return res.headers["set-cookie"]![0]!.split(";")[0]!;
}

beforeEach(async () => {
  await resetDb();
  member = await join("USER");
  admin = await join("ADMIN");
  book = await addBook("느린 산책", { isbn: ISBN, list_price: 20000 });
});

afterAll(() => pool.end());

describe("매입가 설정 (FR-BB-10)", () => {
  it("등급별로 설정하고 수정한다", async () => {
    expect((await put({ BEST: 6000, GOOD: 4000, FAIR: 2000 })).status).toBe(204);
    expect((await quote()).prices).toEqual({ BEST: 6000, GOOD: 4000, FAIR: 2000 });
    expect((await put({ BEST: 7000, GOOD: 4000, FAIR: null })).status).toBe(204);
    expect(await quote()).toMatchObject({ prices: { BEST: 7000, GOOD: 4000, FAIR: null }, unavailable: null });
  });

  it("모두 비우면 매입 불가가 된다", async () => {
    await put({ BEST: 6000, GOOD: 4000, FAIR: 2000 });
    expect((await put(none)).status).toBe(204);
    expect(await quote()).toMatchObject({ prices: none, unavailable: "NO_PRICE" });
    expect((await list()).total).toBe(0);
  });

  it("저장되지 않은 도서는 도서 정보를 저장하고, 있는 도서는 바꾸지 않는다", async () => {
    expect((await put({ BEST: 5000, GOOD: null, FAIR: null }, NEW_ISBN)).status).toBe(204);
    expect(await rows(`SELECT title, list_price FROM books WHERE isbn = '${NEW_ISBN}'`)).toEqual([
      { title: "달빛 서점의 고양이", list_price: 16800 },
    ]);
    await put({ BEST: 5000, GOOD: null, FAIR: null });
    expect(await rows(`SELECT title FROM books WHERE id = ${book}`)).toEqual([{ title: "느린 산책" }]);
    expect((await put({ BEST: 5000, GOOD: null, FAIR: null }, "9788900000008")).body.code).toBe("BOOK_INFO_NOT_FOUND");
  });

  it("매입가는 1원 이상, 정가 이하여야 한다", async () => {
    for (const price of [1, 20000]) expect((await put({ ...none, FAIR: price })).status).toBe(204);
    expect((await put({ ...none, BEST: 20001 })).body.code).toBe("PRICE_OUT_OF_RANGE");
    for (const price of [0, -1, 1.5, "5000", undefined]) {
      expect((await put({ ...none, BEST: price })).body.code).toBe("INVALID_INPUT");
    }
    expect((await quote()).prices).toEqual({ ...none, FAIR: 20000 });
  });

  it("나쁜 등급의 매입가가 더 높을 수 없다", async () => {
    expect((await put({ BEST: 4000, GOOD: 4000, FAIR: 4000 })).status).toBe(204);
    for (const prices of [
      { BEST: 4000, GOOD: 4001, FAIR: null },
      { BEST: null, GOOD: 3000, FAIR: 3001 },
      { BEST: 3000, GOOD: null, FAIR: 3001 },
    ]) {
      expect((await put(prices)).body.code).toBe("PRICE_ORDER");
    }
    expect((await quote()).prices).toEqual({ BEST: 4000, GOOD: 4000, FAIR: 4000 });
  });

  it("매입가를 설정한 도서만 검색하고 최근에 바꾼 도서부터 보여준다", async () => {
    await put({ BEST: 6000, GOOD: null, FAIR: 2000 });
    await put({ BEST: 5000, GOOD: null, FAIR: null }, NEW_ISBN);
    await pool.query("UPDATE buyback_prices SET updated_at = NOW() - INTERVAL 1 DAY WHERE book_id = ?", [book]);
    await addBook("매입가 없는 책");
    const all = await list();
    expect(all).toMatchObject({ total: 2, page: 1, pageSize: 20 });
    expect(all.books.map((row: { isbn: string }) => row.isbn)).toEqual([NEW_ISBN, ISBN]);
    expect(all.books[1]).toEqual({
      isbn: ISBN, title: "느린 산책", author: "저자", publisher: "출판사", publishedDate: "2024-01-01", listPrice: 20000,
      coverUrl: null, prices: { BEST: 6000, GOOD: null, FAIR: 2000 },
    });
    expect((await list("느린")).total).toBe(1);
    expect((await list("없는 책")).books).toEqual([]);
    expect((await list("", 2)).books).toEqual([]);
  });
});

describe("예상 매입가 조회 (FR-BB-01)", () => {
  it("도서 정보와 등급별 예상 매입가를 보여준다", async () => {
    await put({ BEST: 6000, GOOD: 4000, FAIR: 2000 });
    expect(await quote()).toEqual({
      book: {
        isbn: ISBN, title: "느린 산책", author: "저자", publisher: "출판사", publishedDate: "2024-01-01", listPrice: 20000, coverUrl: null,
      },
      prices: { BEST: 6000, GOOD: 4000, FAIR: 2000 },
      unavailable: null,
    });
  });

  it("매입가가 없거나 저장되지 않은 도서는 매입 불가이다", async () => {
    expect((await quote()).unavailable).toBe("NO_PRICE");
    expect(await quote(NEW_ISBN)).toMatchObject({ book: { title: "달빛 서점의 고양이" }, unavailable: "NO_PRICE" });
    expect((await quote("9788900000008")).code).toBe("BOOK_INFO_NOT_FOUND");
    expect((await quote("123")).code).toBe("INVALID_INPUT");
  });

  it("판매 중인 직매입 중고가 10권이면 매입 불가이다", async () => {
    await put({ BEST: 6000, GOOD: 4000, FAIR: 2000 });
    for (let i = 0; i < 9; i++) await addBuybackBook(book);
    // 팔린 책, 회원 중고, 다른 도서는 세지 않는다.
    await addBuybackBook(book, { status: "SOLD" });
    await addMemberBook(book);
    await addBuybackBook(await addBook("다른 책"));
    expect((await quote()).unavailable).toBeNull();
    await addBuybackBook(book);
    expect(await quote()).toMatchObject({ prices: { BEST: 6000 }, unavailable: "ENOUGH_STOCK" });
  });
});

it("로그인해야 조회하고 관리자만 설정한다", async () => {
  expect((await get(`/api/buyback-quotes?isbn=${ISBN}`, "session=wrong")).status).toBe(401);
  expect((await get("/api/admin/buyback-prices", member)).status).toBe(403);
  expect((await put({ BEST: 6000, GOOD: 4000, FAIR: 2000 }, ISBN, member)).status).toBe(403);
});
