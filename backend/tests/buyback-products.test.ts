import bcrypt from "bcrypt";
import type { RowDataPacket } from "mysql2";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.ts";
import { pool, withTransaction } from "../src/db.ts";
import { checkProductPrice } from "../src/modules/buybacks/buyback-products.service.ts";
import { insertUser } from "../src/modules/users/users.repository.ts";
import { addBook, addNew, insert, resetDb } from "./book-fixtures.ts";

const password = "Test1234!";
const passwordHash = await bcrypt.hash(password, 4);
let count = 0;
let me: number;
let cookie: string;
let admin: string;
let book: number;

const rows = async (sql: string, values: unknown[] = []) => (await pool.query<RowDataPacket[]>(sql, values))[0];
const waiting = async (who = admin) => request(app).get("/api/admin/buyback-products/waiting").set("Cookie", who);
const register = (itemId: unknown, price: unknown, who = admin) =>
  request(app).post("/api/admin/buyback-products").set("Cookie", who).send({ itemId, price });

async function join(role: "USER" | "ADMIN" = "USER"): Promise<[number, string]> {
  const n = ++count;
  const email = `product${n}@example.com`;
  const id = await withTransaction((conn) =>
    insertUser(conn, {
      email, passwordHash, name: "김회원", nickname: `진열${n}`, phone: `0105${String(n).padStart(7, "0")}`,
      birthDate: "2000-01-02", role, pointBalance: 0,
    }),
  );
  const res = await request(app).post("/api/auth/login").send({ email, password });
  return [id, res.headers["set-cookie"]![0]!.split(";")[0]!];
}

// 검수가 끝난 책 한 권
async function bought(changes: object = {}, status = "COMPLETED"): Promise<number> {
  const requestId = await insert("buyback_requests", {
    request_no: `P${++count}`, user_id: me, payout_method: "POINT", status, pickup_address: "주소",
  });
  return insert("buyback_items", {
    request_id: requestId, book_id: book, requested_grade: "BEST", expected_price: 6000, grade_prices: "{}",
    judged_grade: "GOOD", final_price: 4000, decision: "ACCEPTED", ...changes,
  });
}

beforeEach(async () => {
  await resetDb();
  [me, cookie] = await join();
  [, admin] = await join("ADMIN");
  book = await addBook("밤의 도서관");
});
afterAll(() => pool.end());

describe("판매가 확인 (FR-BB-09)", () => {
  it.each([
    [17999, 18000, true],
    [18000, 18000, false],
    [18001, 18000, false],
    [19999, null, true],
    [20000, null, false],
  ])("%i원, 새 책 %s원, 정가 20,000원이면 등록 %s", (price, newPrice, ok) => {
    const check = () => checkProductPrice(price, { newPrice, listPrice: 20000 });
    if (ok) expect(check).not.toThrow();
    else expect(check).toThrow(newPrice === null ? "정가(20,000원)" : "새 책 판매가(18,000원)");
  });
});

describe("직매입 중고 상품 등록 (FR-BB-09)", () => {
  it("판정 등급으로 한 권씩 등록하고 도서 상세의 직매입 중고에 보여준다", async () => {
    await addNew(book);
    const [one, two] = [await bought(), await bought({ judged_grade: "FAIR" }, "CONFIRMED")];
    const first = await register(one, 9000);
    const second = await register(two, 7000);
    expect(first.status).toBe(201);
    expect(second.body.id).not.toBe(first.body.id);
    expect(await rows("SELECT id, type, grade, price, status, buyback_item_id FROM products WHERE type = 'BUYBACK' ORDER BY id")).toEqual([
      { id: first.body.id, type: "BUYBACK", grade: "GOOD", price: 9000, status: "ON_SALE", buyback_item_id: one },
      { id: second.body.id, type: "BUYBACK", grade: "FAIR", price: 7000, status: "ON_SALE", buyback_item_id: two },
    ]);
    const { body } = await request(app).get(`/api/books/${book}`);
    expect(body.buybackProducts.map((product: { id: number }) => product.id).sort()).toEqual([first.body.id, second.body.id].sort());
  });

  it("판매 중인 새 책보다 비싸거나 같으면 거절하고, 품절이나 판매 중지면 정가와 비교한다", async () => {
    const newId = await addNew(book);
    const item = await bought();
    const res = await register(item, 18000);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ code: "PRICE_OUT_OF_RANGE", message: "판매가는 새 책 판매가(18,000원)보다 낮아야 합니다." });
    for (const status of ["SOLD_OUT", "STOPPED"]) {
      await pool.query("UPDATE products SET status = ? WHERE id = ?", [status, newId]);
      expect((await register(item, 20000)).body.message).toContain("정가(20,000원)");
    }
    expect((await register(item, 19999)).status).toBe(201);
  });

  it("매입이 확정되고 회원이 팔기로 한 책만 등록한다", async () => {
    const items = [
      await bought({ decision: "RETURNED", judged_grade: "REJECT", final_price: null }),
      await bought({ decision: "PENDING" }, "REPLY_WAIT"),
      await bought({}, "REPLY_WAIT"),
      await bought({ decision: "RETURNED" }, "RETURNED"),
      999999,
    ];
    for (const item of items) expect((await register(item, 5000)).body.code).toBe("NOT_REGISTRABLE");
    expect((await waiting()).body).toMatchObject({ items: [], total: 0 });
  });

  it("같은 책을 동시에 등록해도 한 번만 등록한다", async () => {
    const item = await bought();
    const results = await Promise.all([register(item, 5000), register(item, 6000)]);
    expect(results.map((res) => res.status).sort()).toEqual([201, 409]);
    expect(await rows("SELECT id FROM products WHERE type = 'BUYBACK'")).toHaveLength(1);
  });

  it("등록할 책을 오래된 것부터 보여주고 등록하면 뺀다", async () => {
    await addNew(book);
    const [one, two] = [await bought(), await bought()];
    const { body } = await waiting();
    expect(body).toMatchObject({ total: 2, page: 1, pageSize: 20 });
    expect(body.items.map((item: { id: number }) => item.id)).toEqual([one, two]);
    expect(body.items[0]).toMatchObject({ title: "밤의 도서관", grade: "GOOD", boughtPrice: 4000, listPrice: 20000, newPrice: 18000 });
    await register(one, 5000);
    expect((await waiting()).body.items.map((item: { id: number }) => item.id)).toEqual([two]);
  });

  it("관심 도서로 등록한 회원에게 알린다", async () => {
    await insert("wishlists", { user_id: me, book_id: book });
    await register(await bought(), 9000);
    expect(await rows("SELECT user_id, type, title, content, link_path FROM notifications")).toEqual([
      {
        user_id: me, type: "WISHLIST", title: "관심 도서 중고 등록",
        content: "「밤의 도서관」 직매입 중고(상)가 9,000원에 올라왔습니다.", link_path: `/books/${book}`,
      },
    ]);
  });

  it("관리자만 등록하고, 값이 잘못되면 거절한다", async () => {
    const item = await bought();
    expect((await waiting(cookie)).status).toBe(403);
    expect((await register(item, 5000, cookie)).status).toBe(403);
    for (const price of [0, -1, 1.5, "5000", null]) expect((await register(item, price)).body.code).toBe("INVALID_INPUT");
  });
});
