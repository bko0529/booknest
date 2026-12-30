import { rmSync } from "node:fs";
import bcrypt from "bcrypt";
import type { RowDataPacket } from "mysql2";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.ts";
import { pool, withTransaction } from "../src/db.ts";
import { insertUser } from "../src/modules/users/users.repository.ts";
import { uploadFolder } from "../src/uploads.ts";
import { addBook, addMemberBook, addNew, insert, resetDb } from "./book-fixtures.ts";

const password = "Test1234!";
const passwordHash = await bcrypt.hash(password, 4);
const folder = uploadFolder("products");
const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(100, 1)]);
// 모의 도서 정보 API에 있는 책
const ISBN = "9788900000015";

let count = 0;
let me: number;
let cookie: string;
let seller: number;
let sellerCookie: string;
let admin: string;
let book: number;

const rows = async (sql: string, values: unknown[] = []) => (await pool.query<RowDataPacket[]>(sql, values))[0];
const notices = async (userId = me) =>
  (await rows("SELECT title, content FROM notifications WHERE user_id = ? ORDER BY id", [userId])).map((row) => [row.title, row.content]);
const wish = (targetPrice: number | null, userId = me) =>
  insert("wishlists", { user_id: userId, book_id: book, target_price: targetPrice });
const setTarget = (targetPrice: unknown, id = book, who = cookie) =>
  request(app).put(`/api/wishlists/${id}/target-price`).set("Cookie", who).send({ targetPrice });
const getWish = async () => (await request(app).get(`/api/wishlists/${book}`).set("Cookie", cookie)).body;

async function join(role: "USER" | "ADMIN" = "USER"): Promise<[number, string]> {
  const n = ++count;
  const email = `target${n}@example.com`;
  const id = await withTransaction((conn) =>
    insertUser(conn, {
      email, passwordHash, name: "김회원", nickname: `희망${n}`, phone: `0104${String(n).padStart(7, "0")}`,
      birthDate: "2000-01-02", role, pointBalance: 0,
    }),
  );
  await pool.query("UPDATE users SET bank_name = '신한은행', account_number = '110123456789', account_holder = '김회원' WHERE id = ?", [id]);
  const res = await request(app).post("/api/auth/login").send({ email, password });
  return [id, res.headers["set-cookie"]![0]!.split(";")[0]!];
}

beforeEach(async () => {
  await resetDb();
  rmSync(folder, { recursive: true, force: true });
  [me, cookie] = await join();
  [seller, sellerCookie] = await join();
  [, admin] = await join("ADMIN");
  book = await addBook("달빛 서점", { isbn: ISBN });
});
afterAll(async () => {
  rmSync(folder, { recursive: true, force: true });
  await pool.end();
});

describe("희망 가격 정하기 (FR-SC-11)", () => {
  it("정하고 바꾸고 지울 수 있다", async () => {
    await wish(null);
    expect(await getWish()).toEqual({ wished: true, targetPrice: null });
    for (const price of [9000, 9000, 100, 20000, null]) {
      expect((await setTarget(price)).status).toBe(204);
      expect(await getWish()).toEqual({ wished: true, targetPrice: price });
    }
    const list = await request(app).get("/api/wishlists").set("Cookie", cookie);
    expect(list.body.books[0]).toMatchObject({ id: book, listPrice: 20000, targetPrice: null });
  });

  it("100원 단위이고 정가 이하여야 한다", async () => {
    await wish(null);
    for (const price of [0, -100, 50, 9050, 100.5, "9000", undefined]) expect((await setTarget(price)).status).toBe(400);
    const res = await setTarget(20100);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ code: "PRICE_OUT_OF_RANGE", message: "희망 가격은 정가(20,000원)보다 높을 수 없습니다." });
    expect((await getWish()).targetPrice).toBeNull();
  });

  it("내 관심 도서에만 정할 수 있다", async () => {
    await wish(null, seller);
    expect((await setTarget(9000)).body.code).toBe("WISH_NOT_FOUND");
    expect((await setTarget(9000, book, "")).status).toBe(401);
    expect((await rows("SELECT target_price FROM wishlists"))[0]!.target_price).toBeNull();
  });
});

describe("희망 가격 알림 (FR-SC-11)", () => {
  const fields = { grade: "GOOD", description: "설명", shippingFee: "3000" };
  const sell = (price: number) =>
    request(app).post("/api/member-products").set("Cookie", sellerCookie)
      .field({ ...fields, isbn: ISBN, price: String(price) }).attach("images", jpg, "a.jpg");
  const edit = (id: number, price: number) =>
    request(app).put(`/api/member-products/${id}`).set("Cookie", sellerCookie)
      .field({ ...fields, price: String(price) }).attach("images", jpg, "a.jpg");

  it("희망 가격 이하로 등록된 회원 중고만 알린다. 배송비는 넣지 않고 비교한다", async () => {
    await wish(9000);
    expect((await sell(9100)).status).toBe(201);
    expect(await notices()).toEqual([]);
    expect((await sell(9000)).status).toBe(201);
    expect(await notices()).toEqual([
      ["희망 가격 상품 등록", "「달빛 서점」 회원 중고(상)가 희망 가격 이하인 9,000원에 올라왔습니다."],
    ]);
  });

  it("희망 가격을 정하지 않은 회원에게는 전처럼 중고 등록을 알린다", async () => {
    const [other] = await join();
    await wish(null);
    await wish(5000, other);
    await wish(20000, seller); // 판매 회원 자신에게는 알리지 않는다.
    await sell(9000);
    expect(await notices()).toEqual([["관심 도서 중고 등록", "「달빛 서점」 회원 중고(상)가 9,000원에 올라왔습니다."]]);
    expect(await notices(other)).toEqual([]);
    expect(await notices(seller)).toEqual([]);
  });

  it("희망 가격보다 높던 판매가가 희망 가격 이하로 바뀔 때만 알린다", async () => {
    await wish(9000);
    const id = await addMemberBook(book, { seller_id: seller, price: 10000, image_urls: "[]" });
    await edit(id, 9100);
    expect(await notices()).toEqual([]);
    expect((await edit(id, 9000)).status).toBe(204);
    const expected = [["희망 가격 도달", "「달빛 서점」 회원 중고(상)의 판매가가 희망 가격 이하인 9,000원으로 바뀌었습니다."]];
    expect(await notices()).toEqual(expected);
    // 이미 희망 가격 이하였거나 가격을 올리면 다시 알리지 않는다.
    await edit(id, 8000);
    await edit(id, 8500);
    expect(await notices()).toEqual(expected);
  });

  it("직매입 중고를 등록할 때도 비교한다", async () => {
    await wish(9000);
    for (const price of [9100, 8900]) {
      const requestId = await insert("buyback_requests", {
        request_no: `G${++count}`, user_id: seller, payout_method: "POINT", status: "COMPLETED", pickup_address: "주소",
      });
      const itemId = await insert("buyback_items", {
        request_id: requestId, book_id: book, requested_grade: "BEST", expected_price: 6000, grade_prices: "{}",
        judged_grade: "FAIR", final_price: 4000, decision: "ACCEPTED",
      });
      expect((await request(app).post("/api/admin/buyback-products").set("Cookie", admin).send({ itemId, price })).status).toBe(201);
    }
    expect(await notices()).toEqual([
      ["희망 가격 상품 등록", "「달빛 서점」 직매입 중고(중)가 희망 가격 이하인 8,900원에 올라왔습니다."],
    ]);
  });

  it.each([
    [18000, 10, 1],
    [18100, 10, 0],
    [18000, 0, 0], // 품절로 등록하면 알리지 않는다.
  ])("새 책을 %i원, 재고 %i권으로 등록하면 알림 %i개", async (price, stock, expected) => {
    const [other] = await join();
    await wish(18000);
    await wish(null, other);
    const [category] = await rows("SELECT id FROM categories LIMIT 1");
    const res = await request(app).post("/api/admin/books").set("Cookie", admin).send({
      isbn: ISBN, title: "달빛 서점", author: "저자", publisher: "출판사", publishedDate: "2024-01-01", categoryId: category!.id,
      coverUrl: "/covers/sample.svg", listPrice: 20000, price, description: "소개", toc: null, stock,
    });
    expect(res.status).toBe(201);
    expect(await notices()).toEqual(
      Array(expected).fill(["희망 가격 상품 등록", "「달빛 서점」 새 책이 희망 가격 이하인 18,000원에 올라왔습니다."]),
    );
    expect(await notices(other)).toEqual([]);
  });

  it("판매 중인 새 책의 가격을 희망 가격 이하로 내리면 알린다", async () => {
    await wish(18500);
    await addNew(book, "ON_SALE", 19000);
    const change = (price: number) =>
      request(app).patch(`/api/admin/books/${book}`).set("Cookie", admin)
        .send({ price, coverUrl: "/covers/sample.svg", description: "소개", toc: null });
    expect((await change(18600)).status).toBe(204);
    expect(await notices()).toEqual([]);
    await change(18500);
    await change(18000);
    expect(await notices()).toEqual([["희망 가격 도달", "「달빛 서점」 새 책의 판매가가 희망 가격 이하인 18,500원으로 바뀌었습니다."]]);
  });

  it("품절이면 가격을 내려도 알리지 않고, 다시 들어왔을 때 희망 가격 이하이면 알린다", async () => {
    const [low] = await join();
    await wish(18000);
    await wish(17900, low);
    await addNew(book, "SOLD_OUT", 19000);
    await request(app).patch(`/api/admin/books/${book}`).set("Cookie", admin)
      .send({ price: 18000, coverUrl: "/covers/sample.svg", description: "소개", toc: null });
    expect(await notices()).toEqual([]);
    await request(app).post(`/api/admin/books/${book}/restocks`).set("Cookie", admin).send({ quantity: 1 });
    expect(await notices()).toEqual([["관심 도서 재입고", "「달빛 서점」 새 책이 다시 들어왔습니다."]]);
    expect(await notices(low)).toEqual([]);
  });
});
