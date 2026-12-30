import bcrypt from "bcrypt";
import request from "supertest";
import { afterAll, beforeEach, expect, it } from "vitest";
import { app } from "../src/app.ts";
import { pool, withTransaction } from "../src/db.ts";
import { insertUser } from "../src/modules/users/users.repository.ts";
import { addBook, addBuybackBook, addMemberBook, insert, resetDb, sell } from "./book-fixtures.ts";

const ISBN = "9788912345678";
let cookie: string;
let book: number;

const compare = (query: object = {}, who = cookie) =>
  request(app).get("/api/sell-comparisons").query({ isbn: ISBN, grade: "GOOD", ...query }).set("Cookie", who);

async function trade(price: number, grade = "GOOD", ago = "1 DAY") {
  const id = await addMemberBook(book, { grade, status: "SOLD" });
  await sell(id, 1, { item: "CONFIRMED" });
  await pool.query(`UPDATE order_items SET unit_price = ?, confirmed_at = NOW() - INTERVAL ${ago} WHERE product_id = ?`, [price, id]);
}

beforeEach(async () => {
  await resetDb();
  await withTransaction(async (conn) =>
    insertUser(conn, {
      email: "me@example.com", passwordHash: await bcrypt.hash("Test1234!", 4), name: "김회원", nickname: "책갈피",
      phone: "01055556666", birthDate: "2000-01-02", role: "USER", pointBalance: 0,
    }),
  );
  const res = await request(app).post("/api/auth/login").send({ email: "me@example.com", password: "Test1234!" });
  cookie = res.headers["set-cookie"]![0]!.split(";")[0]!;
  book = await addBook("달빛 서점", { isbn: ISBN });
});
afterAll(() => pool.end());

it("북네스트에 팔 때와 회원에게 팔 때 받을 금액을 함께 돌려준다", async () => {
  await insert("buyback_prices", { book_id: book, grade: "GOOD", price: 5005 });
  await trade(9000);
  await trade(9999);
  await trade(1000, "BEST"); // 다른 등급은 세지 않는다.
  const { status, body } = await compare();
  expect(status).toBe(200);
  expect(body.book).toMatchObject({ isbn: ISBN, title: "달빛 서점" });
  // 적립금은 5,005원의 110%인 5,505.5원에서 1원 미만을 버린다.
  expect(body.booknest).toEqual({ unavailable: null, cash: 5005, point: 5505 });
  // 평균 9,499.5원을 반올림한 9,500원에서 수수료 10%를 뺀다.
  expect(body.member).toEqual({ averagePrice: 9500, count: 2, fee: 950, amount: 8550 });
});

it("고른 등급의 매입가가 없으면 매입 불가라고 알려준다", async () => {
  expect((await compare()).body.booknest).toEqual({ unavailable: "NO_PRICE" });
  await insert("buyback_prices", { book_id: book, grade: "BEST", price: 6000 });
  expect((await compare()).body.booknest).toEqual({ unavailable: "NO_PRICE" });
  expect((await compare({ grade: "BEST" })).body.booknest).toMatchObject({ cash: 6000, point: 6600 });
});

it("판매 중인 직매입 중고가 10권이면 매입 불가라고 알려준다", async () => {
  await insert("buyback_prices", { book_id: book, grade: "GOOD", price: 5000 });
  for (let i = 0; i < 9; i++) await addBuybackBook(book);
  expect((await compare()).body.booknest.unavailable).toBeNull();
  await addBuybackBook(book);
  expect((await compare()).body.booknest).toEqual({ unavailable: "ENOUGH_STOCK" });
});

it("최근 6개월 거래가 없으면 회원에게 팔 때를 비운다", async () => {
  await trade(9000, "GOOD", "7 MONTH");
  await trade(9000, "FAIR");
  expect((await compare()).body.member).toBeNull();
});

it("로그인, ISBN, 등급을 확인한다", async () => {
  expect((await compare({}, "")).status).toBe(401);
  expect((await compare({ isbn: "123" })).status).toBe(400);
  expect((await compare({ grade: "NEW" })).status).toBe(400);
  expect((await compare({ isbn: "9788900000008" })).status).toBe(404);
});
