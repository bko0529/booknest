import bcrypt from "bcrypt";
import type { RowDataPacket } from "mysql2";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.ts";
import { pool, withTransaction } from "../src/db.ts";
import { insertUser } from "../src/modules/users/users.repository.ts";
import { addBook, addMemberBook, addNew, insert, resetDb } from "./book-fixtures.ts";

const password = "Test1234!";
const passwordHash = await bcrypt.hash(password, 4);

let phone = 6000_0000;
let count = 0;
let seller: number;
let me: number;
let cookie: string;
let book: number;

const rows = async (sql: string, values: unknown[] = []) => (await pool.query<RowDataPacket[]>(sql, values))[0];
const page = (id: number | string, query = "") => request(app).get(`/api/sellers/${id}${query}`);
const rate = (orderId: number, body: object = { sellerId: seller, rating: 4 }, who = cookie) =>
  request(app).post(`/api/orders/${orderId}/seller-ratings`).set("Cookie", who).send(body);
const detail = async (orderId: number) => (await request(app).get(`/api/orders/${orderId}`).set("Cookie", cookie)).body;
const ratings = async () => (await rows("SELECT seller_rating AS n FROM order_items ORDER BY id")).map((row) => row.n);
const add = (changes: object = {}) => addMemberBook(book, { seller_id: seller, ...changes });

async function join(nickname: string): Promise<[number, string]> {
  const email = `user${++phone}@example.com`;
  const id = await withTransaction((conn) =>
    insertUser(conn, {
      email, passwordHash, name: "김비밀", nickname, phone: `010${phone}`, birthDate: "2000-01-02", role: "USER", pointBalance: 0,
    }),
  );
  const res = await request(app).post("/api/auth/login").send({ email, password });
  return [id, res.headers["set-cookie"]![0]!.split(";")[0]!];
}

// 한 판매자에게 산 주문을 만든다. 상품마다 상태를 정한다.
async function order(items: [productId: number, status: string][], { status = "PAID", from = seller as number | null } = {}) {
  const orderId = await insert("orders", {
    order_no: `S${++count}`, user_id: me, status, items_amount: 1000, pay_amount: 1000, payment_method: "카드",
    recipient: "김수령", recipient_phone: "01012345678", zipcode: "00101", address: "주소", expires_at: new Date(),
  });
  const deliveryId = await insert("deliveries", { order_id: orderId, seller_id: from, status: "DELIVERED" });
  for (const [productId, item] of items) {
    await insert("order_items", {
      order_id: orderId, delivery_id: deliveryId, product_id: productId, unit_price: 9000, status: item,
    });
  }
  return orderId;
}

beforeEach(async () => {
  await resetDb();
  [seller] = await join("책방주인");
  [me, cookie] = await join("구매왕");
  book = await addBook("달빛 서점", { cover_url: "/cover.jpg" });
});
afterAll(() => pool.end());

describe("판매자 페이지 (FR-SC-09)", () => {
  it("로그인하지 않아도 판매 중인 상품을 최신순으로 보여주고, 다른 개인정보는 보내지 않는다", async () => {
    const first = await add({ created_at: "2026-01-02" });
    const older = await add({ created_at: "2026-01-01", grade: "BEST", price: 12000, shipping_fee: 0 });
    for (const status of ["HELD", "SOLD", "DELETED"]) await add({ status });
    await add({ status: "HIDDEN", hidden_reason: "사유" });
    await addMemberBook(book);
    const res = await page(seller);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      id: seller, nickname: "책방주인", rating: null, bundleDiscount: null, total: 2, page: 1, pageSize: 20,
      products: [
        { id: first, bookId: book, title: "달빛 서점", coverUrl: "/cover.jpg", grade: "GOOD", price: 9000, shippingFee: 3000 },
        { id: older, bookId: book, title: "달빛 서점", coverUrl: "/cover.jpg", grade: "BEST", price: 12000, shippingFee: 0 },
      ],
    });
  });

  it("20개씩 나눠 보여준다", async () => {
    for (let i = 0; i < 21; i++) await add();
    expect((await page(seller)).body.products).toHaveLength(20);
    expect((await page(seller, "?page=2")).body).toMatchObject({ total: 21, page: 2, products: [{}] });
    expect((await page(seller, "?page=x")).body.page).toBe(1);
  });

  it("다 팔았어도 판매자는 보여주고, 판매한 적이 없거나 탈퇴한 회원은 보여주지 않는다", async () => {
    await add({ status: "SOLD" });
    expect((await page(seller)).body).toMatchObject({ nickname: "책방주인", products: [], total: 0 });
    expect((await page(me)).body.code).toBe("SELLER_NOT_FOUND");
    expect((await page(999999)).status).toBe(404);
    expect((await page("abc")).status).toBe(400);
    await pool.query("UPDATE users SET status = 'WITHDRAWN' WHERE id = ?", [seller]);
    expect((await page(seller)).status).toBe(404);
  });
});

describe("판매자 평가 (FR-PO-08)", () => {
  it("구매확정한 주문에 평점을 남기면 평균이 바뀐다", async () => {
    await add();
    const product = await add({ status: "SOLD" });
    const id = await order([[product, "CONFIRMED"]]);
    expect((await detail(id)).groups[0]).toMatchObject({ sellerId: seller, sellerRating: null, canRateSeller: true });
    expect((await rate(id)).status).toBe(204);
    expect((await detail(id)).groups[0]).toMatchObject({ sellerRating: 4, canRateSeller: false });
    expect((await page(seller)).body.rating).toBe(4);

    await rate(await order([[product, "CONFIRMED"]]), { sellerId: seller, rating: 1 });
    expect((await page(seller)).body.rating).toBe(2.5);
    expect((await request(app).get(`/api/books/${book}`)).body.memberProducts[0]).toMatchObject({ sellerId: seller, sellerRating: 2.5 });
  });

  it("같은 판매자의 책을 여러 권 샀어도 한 번만 남긴다", async () => {
    const id = await order([[await add(), "REFUNDED"], [await add(), "CONFIRMED"], [await add(), "CONFIRMED"]]);
    expect((await rate(id)).status).toBe(204);
    const again = await rate(id, { sellerId: seller, rating: 1 });
    expect([again.status, again.body.code]).toEqual([409, "ALREADY_RATED"]);
    expect(await ratings()).toEqual([null, 4, null]);
  });

  it("동시에 두 번 남겨도 하나만 저장한다", async () => {
    const id = await order([[await add(), "CONFIRMED"], [await add(), "CONFIRMED"]]);
    const results = await Promise.all([rate(id), rate(id)]);
    expect(results.map((res) => res.status).sort()).toEqual([204, 409]);
    expect((await ratings()).filter((n) => n !== null)).toEqual([4]);
  });

  it.each(["ORDERED", "DISPUTED", "REFUNDED", "CANCELED"])("구매확정하지 않은 주문(%s)에는 남길 수 없다", async (status) => {
    const id = await order([[await add(), status]]);
    expect((await detail(id)).groups[0].canRateSeller).toBe(false);
    const res = await rate(id);
    expect([res.status, res.body.code]).toEqual([409, "NOT_CONFIRMED"]);
    expect(await ratings()).toEqual([null]);
  });

  it("평점은 1점부터 5점까지의 정수만 받는다", async () => {
    const id = await order([[await add(), "CONFIRMED"]]);
    for (const rating of [0, 6, 4.5, "5", null, undefined]) {
      expect((await rate(id, { sellerId: seller, rating })).body.code).toBe("INVALID_INPUT");
    }
    expect((await rate(id, { sellerId: seller, rating: 1 })).status).toBe(204);
    const other = await order([[await add(), "CONFIRMED"]]);
    expect((await rate(other, { sellerId: seller, rating: 5 })).status).toBe(204);
  });

  it("다른 회원의 주문, 결제하지 않은 주문, 그 판매자에게 사지 않은 주문에는 남길 수 없다", async () => {
    const id = await order([[await add(), "CONFIRMED"]]);
    const [stranger, other] = await join("다른회원");
    expect((await rate(id, undefined, other)).status).toBe(404);
    expect((await rate(id, { sellerId: stranger, rating: 5 })).status).toBe(404);
    expect((await rate(await order([[await add(), "CONFIRMED"]], { status: "PENDING" }))).status).toBe(404);
    expect((await rate(id, undefined, "session=wrong")).status).toBe(401);
    expect(await ratings()).toEqual([null, null]);
  });

  it("북네스트가 파는 새 책에는 판매자 평점이 없다", async () => {
    const id = await order([[await addNew(book), "CONFIRMED"]], { from: null });
    expect((await detail(id)).groups[0]).toMatchObject({ sellerId: null, sellerRating: null, canRateSeller: false });
    expect((await rate(id)).status).toBe(404);
  });
});
