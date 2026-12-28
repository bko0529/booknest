import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import bcrypt from "bcrypt";
import type { RowDataPacket } from "mysql2";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.ts";
import { pool, withTransaction } from "../src/db.ts";
import { addAddress } from "../src/modules/addresses/addresses.service.ts";
import { insertUser } from "../src/modules/users/users.repository.ts";
import { withdraw } from "../src/modules/users/withdrawal.service.ts";
import { uploadFolder } from "../src/uploads.ts";
import { addBook, addMemberBook, addNew, insert, resetDb } from "./book-fixtures.ts";

const password = "Test1234!";
const passwordHash = await bcrypt.hash(password, 4);
let count = 0;
let me: number;
let other: number;
let cookie: string;
let otherCookie: string;
let email: string;
let book: number;

const rows = async (sql: string, values: unknown[] = []) => (await pool.query<RowDataPacket[]>(sql, values))[0];
const one = async (sql: string, values: unknown[] = []) => (await rows(sql, values))[0]!;
const leave = (who = cookie) => request(app).delete("/api/users/me").set("Cookie", who).send({});
const blockers = async (who = cookie) =>
  (await request(app).get("/api/users/me/withdrawal-blockers").set("Cookie", who)).body.blockers;
const login = (address: string) => request(app).post("/api/auth/login").send({ email: address, password });
const statusOf = async (id: number) => (await one("SELECT status FROM users WHERE id = ?", [id])).status;

async function join(role: "USER" | "ADMIN" = "USER"): Promise<[number, string, string]> {
  const n = ++count;
  const address = `leave${n}@example.com`;
  const id = await withTransaction((conn) =>
    insertUser(conn, {
      email: address, passwordHash, name: "김회원", nickname: `떠날회원${n}`, phone: `0107${String(n).padStart(7, "0")}`,
      birthDate: "2000-01-02", role, pointBalance: 1500,
    }),
  );
  return [id, (await login(address)).headers["set-cookie"]![0]!.split(";")[0]!, address];
}

// 주문 상품 하나. 판매 회원이 있으면 회원 중고이다.
async function order(buyer: number, itemStatus: string, { seller = null as number | null, status = "PAID" } = {}) {
  const product = seller
    ? await addMemberBook(book, { seller_id: seller, status: "SOLD" })
    : await addNew(await addBook("새 책"));
  const orderId = await insert("orders", {
    order_no: `W${++count}`, user_id: buyer, status, items_amount: 1000, pay_amount: 1000,
    recipient: "김독서", recipient_phone: "01012345678", zipcode: "00000", address: "주소", expires_at: new Date(),
  });
  const deliveryId = await insert("deliveries", { order_id: orderId, seller_id: seller, status: "DELIVERED" });
  return insert("order_items", {
    order_id: orderId, delivery_id: deliveryId, product_id: product, unit_price: 1000, status: itemStatus,
  });
}

const buyback = (status: string) =>
  insert("buyback_requests", { request_no: `W${++count}`, user_id: me, payout_method: "POINT", status, pickup_address: "주소" });
const settlement = async (status: string) =>
  insert("settlements", {
    user_id: me, buyback_request_id: await buyback("COMPLETED"), amount: 1000, status, scheduled_date: "2026-12-29",
  });

beforeEach(async () => {
  await resetDb();
  [me, cookie, email] = await join();
  [other, otherCookie] = await join();
  book = await addBook("밤의 도서관");
});
afterAll(() => pool.end());

describe("탈퇴 제한 (FR-UM-07)", () => {
  it("남은 일이 없으면 막는 것이 없다", async () => {
    expect(await blockers()).toEqual([]);
  });

  it.each<[string, string, string, () => Promise<unknown>]>([
    ["구매확정하지 않은 주문", "ORDER", "처리 중인 주문 1건", () => order(me, "ORDERED")],
    ["결제하는 중인 주문", "ORDER", "처리 중인 주문 1건", () => order(me, "ORDERED", { status: "PENDING" })],
    ["판 책이 거래 중", "SALE", "처리 중인 판매 1건", () => order(other, "ORDERED", { seller: me })],
    ["반품 요청", "RETURN", "처리 중인 반품 1건", () => order(me, "RETURN_REQUESTED")],
    ["산 책의 분쟁", "DISPUTE", "처리 중인 분쟁 1건", () => order(me, "DISPUTED", { seller: other })],
    ["판 책의 분쟁", "DISPUTE", "처리 중인 분쟁 1건", () => order(other, "DISPUTED", { seller: me })],
    ["수거를 기다리는 매입", "BUYBACK", "진행 중인 매입 신청 1건", () => buyback("PICKUP_WAIT")],
    ["정산을 기다리는 매입", "BUYBACK", "진행 중인 매입 신청 1건", () => buyback("CONFIRMED")],
    ["판매 중인 상품", "PRODUCT", "판매 중인 상품 1건", () => addMemberBook(book, { seller_id: me })],
    ["구매자가 결제하는 중인 상품", "PRODUCT", "판매 중인 상품 1건", () => addMemberBook(book, { seller_id: me, status: "HELD" })],
    ["정산 예정 금액", "SETTLEMENT", "정산 대기 금액 1건", () => settlement("SCHEDULED")],
    ["보류된 정산", "SETTLEMENT", "정산 대기 금액 1건", () => settlement("HOLD")],
  ])("%s이 있으면 탈퇴할 수 없다", async (_name, code, text, prepare) => {
    await prepare();
    expect(await blockers()).toMatchObject([{ code, count: 1 }]);
    const res = await leave();
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ code: "WITHDRAWAL_BLOCKED", message: `${text}이 남아 있어 탈퇴할 수 없습니다.` });
    expect(await one("SELECT status, email, point_balance FROM users WHERE id = ?", [me])).toEqual({
      status: "ACTIVE", email, point_balance: 1500,
    });
  });

  it("남은 일이 여러 가지면 모두 알려준다", async () => {
    await order(me, "ORDERED");
    await order(me, "ORDERED");
    await addMemberBook(book, { seller_id: me });
    expect((await leave()).body.message).toBe("처리 중인 주문 2건, 판매 중인 상품 1건이 남아 있어 탈퇴할 수 없습니다.");
  });

  it("끝난 일과 다른 회원의 일은 막지 않는다", async () => {
    for (const status of ["CONFIRMED", "CANCELED", "REFUNDED"]) await order(me, status, { seller: other });
    await order(me, "ORDERED", { status: "FAILED" });
    await order(other, "ORDERED");
    for (const status of ["COMPLETED", "RETURNED", "CANCELED"]) await buyback(status);
    for (const status of ["SOLD", "DELETED"]) await addMemberBook(book, { seller_id: me, status });
    await addMemberBook(book, { seller_id: other });
    await settlement("DONE");
    expect(await blockers()).toEqual([]);
    expect((await leave()).status).toBe(204);
  });

  it("로그인한 회원만 탈퇴할 수 있고, 관리자는 탈퇴할 수 없다", async () => {
    expect((await request(app).delete("/api/users/me")).status).toBe(401);
    const [id, admin] = await join("ADMIN");
    expect((await leave(admin)).body.code).toBe("MEMBER_ONLY");
    expect(await statusOf(id)).toBe("ACTIVE");
  });
});

describe("회원 탈퇴 (FR-UM-07)", () => {
  it("개인정보와 혼자 쓰던 자료를 지우고 거래 기록은 남긴다", async () => {
    await pool.query("UPDATE users SET bank_name = '달빛은행', account_number = '123', account_holder = '김회원' WHERE id = ?", [me]);
    const itemId = await order(me, "CONFIRMED");
    await insert("addresses", { user_id: me, recipient: "김수령", phone: "01012345678", zipcode: "00101", address: "달빛로 1", address_detail: "1호" });
    await insert("notifications", { user_id: me, type: "ORDER", title: "알림", content: "내용" });
    await insert("cart_items", { user_id: me, product_id: await addNew(book), price_when_added: 1000 });
    await insert("wishlists", { user_id: me, book_id: book });
    await insert("bookshelf_items", { user_id: me, book_id: book });
    await insert("reading_notes", { user_id: me, book_id: book, thought: "감상" });
    await insert("listing_drafts", { user_id: me, book_id: book });
    await insert("wishlists", { user_id: other, book_id: book });
    await login(email); // 다른 기기의 로그인

    const res = await leave();
    expect(res.status).toBe(204);
    expect(res.headers["set-cookie"]![0]).toMatch(/^session=;/);
    expect(await one("SELECT * FROM users WHERE id = ?", [me])).toMatchObject({
      email: `withdrawn_${me}`, password_hash: "", name: "탈퇴한 회원", nickname: expect.stringMatching(/^withdrawn_[0-9a-f]{20}$/),
      phone: null, birth_date: null, status: "WITHDRAWN", bank_name: null, account_number: null, account_holder: null,
      point_balance: 0,
    });
    for (const table of ["sessions", "addresses", "notifications", "cart_items", "wishlists", "bookshelf_items", "reading_notes", "listing_drafts"]) {
      expect(await rows(`SELECT 1 FROM ${table} WHERE user_id = ?`, [me]), table).toHaveLength(0);
    }
    expect(await rows("SELECT 1 FROM wishlists WHERE user_id = ?", [other])).toHaveLength(1);
    expect(await rows("SELECT 1 FROM order_items WHERE id = ?", [itemId])).toHaveLength(1);
  });

  it("남은 적립금을 소멸시키고 내역을 남긴다", async () => {
    await leave();
    expect(await rows("SELECT amount, reason FROM point_histories WHERE user_id = ?", [me])).toEqual([
      { amount: -1500, reason: "EXPIRE" },
    ]);
  });

  it("적립금이 없으면 소멸 내역을 남기지 않는다", async () => {
    await pool.query("UPDATE users SET point_balance = 0 WHERE id = ?", [me]);
    expect((await leave()).status).toBe(204);
    expect(await rows("SELECT 1 FROM point_histories WHERE user_id = ?", [me])).toHaveLength(0);
  });

  it("탈퇴하면 로그인이 풀리고 다시 로그인할 수 없으며, 같은 정보로 새로 가입할 수 있다", async () => {
    const { phone, nickname } = await one("SELECT phone, nickname FROM users WHERE id = ?", [me]);
    await leave();
    expect((await request(app).get("/api/users/me").set("Cookie", cookie)).status).toBe(401);
    expect((await leave()).status).toBe(401);
    expect((await login(email)).body.code).toBe("LOGIN_FAILED");
    await withTransaction((conn) =>
      insertUser(conn, { email, passwordHash, name: "김회원", nickname, phone, birthDate: "2000-01-02", role: "USER", pointBalance: 0 }),
    );
    expect((await login(email)).status).toBe(200);
  });

  it("관리자가 숨긴 상품은 사진과 함께 삭제한다", async () => {
    const name = `${randomUUID()}.jpg`;
    const file = path.join(uploadFolder("products"), name);
    mkdirSync(uploadFolder("products"), { recursive: true });
    writeFileSync(file, "사진");
    const id = await addMemberBook(book, {
      seller_id: me, status: "HIDDEN", hidden_reason: "책이 아님", image_urls: JSON.stringify([`/api/product-images/${name}`]),
    });
    expect((await leave()).status).toBe(204);
    expect(await one("SELECT status, image_urls FROM products WHERE id = ?", [id])).toEqual({ status: "DELETED", image_urls: null });
    expect(existsSync(file)).toBe(false);
  });

  it("상대방의 주문과 장바구니에는 탈퇴한 회원으로 보인다", async () => {
    const itemId = await order(other, "CONFIRMED", { seller: me });
    const { order_id: orderId } = await one("SELECT order_id FROM order_items WHERE id = ?", [itemId]);
    const product = await addMemberBook(book, { seller_id: me, status: "SOLD" });
    await insert("cart_items", { user_id: other, product_id: product, price_when_added: 9000 });
    await leave();
    const detail = await request(app).get(`/api/orders/${orderId}`).set("Cookie", otherCookie);
    const cart = await request(app).get("/api/cart-items").set("Cookie", otherCookie);
    for (const res of [detail, cart]) {
      expect(res.status).toBe(200);
      expect(JSON.stringify(res.body)).toContain("탈퇴한 회원");
      expect(JSON.stringify(res.body)).not.toContain("withdrawn_");
    }
  });

  it("동시에 두 번 요청해도 적립금은 한 번만 소멸한다", async () => {
    const results = await Promise.allSettled([withdraw(me), withdraw(me)]);
    expect(results.map(({ status }) => status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(await rows("SELECT 1 FROM point_histories WHERE user_id = ?", [me])).toHaveLength(1);
  });

  it("탈퇴한 뒤에는 배송지가 새로 생기지 않는다", async () => {
    await leave();
    const address = { recipient: "김수령", phone: "01012345678", zipcode: "00101", address: "달빛로 1", addressDetail: "1호", isDefault: true };
    await expect(addAddress(me, address)).rejects.toMatchObject({ code: "LOGIN_REQUIRED" });
    expect(await rows("SELECT 1 FROM addresses WHERE user_id = ?", [me])).toHaveLength(0);
  });
});
