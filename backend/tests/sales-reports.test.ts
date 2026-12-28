import bcrypt from "bcrypt";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.ts";
import { pool, withTransaction } from "../src/db.ts";
import { insertUser } from "../src/modules/users/users.repository.ts";
import { addBook, addBuybackBook, addMemberBook, addNew, insert, resetDb } from "./book-fixtures.ts";

const password = "Test1234!";
const passwordHash = await bcrypt.hash(password, 4);
let count = 0;
let me: number;
let cookie: string;
let admin: string;
let book: number;

const report = (from: unknown, to: unknown, who = admin) =>
  request(app).get("/api/admin/sales-reports").query({ from, to } as object).set("Cookie", who);

async function join(role: "USER" | "ADMIN" = "USER"): Promise<[number, string]> {
  const n = ++count;
  const email = `sales${n}@example.com`;
  const id = await withTransaction((conn) =>
    insertUser(conn, {
      email, passwordHash, name: "김회원", nickname: `집계${n}`, phone: `0106${String(n).padStart(7, "0")}`,
      birthDate: "2000-01-02", role, pointBalance: 0,
    }),
  );
  const res = await request(app).post("/api/auth/login").send({ email, password });
  return [id, res.headers["set-cookie"]![0]!.split(";")[0]!];
}

// 구매확정된 주문 상품. 시각은 한국 시각으로 적는다.
async function confirmed(productId: number, changes: object = {}, at = "2026-12-10T12:00:00"): Promise<number> {
  const orderId = await insert("orders", {
    order_no: `S${++count}`, user_id: me, status: "PAID", items_amount: 1000, pay_amount: 1000,
    recipient: "김독서", recipient_phone: "01012345678", zipcode: "00000", address: "주소", expires_at: new Date(),
  });
  const deliveryId = await insert("deliveries", { order_id: orderId, status: "DELIVERED", shipping_fee: 3000 });
  return insert("order_items", {
    order_id: orderId, delivery_id: deliveryId, product_id: productId, quantity: 1, unit_price: 10000,
    status: "CONFIRMED", confirmed_at: new Date(`${at}+09:00`), ...changes,
  });
}

const settle = (itemId: number, fee: number) =>
  insert("settlements", { user_id: me, order_item_id: itemId, fee, amount: 1000, scheduled_date: "2026-12-11" });

beforeEach(async () => {
  await resetDb();
  [me, cookie] = await join();
  [, admin] = await join("ADMIN");
  book = await addBook("밤의 도서관");
});
afterAll(() => pool.end());

describe("판매 현황 (FR-MF-11)", () => {
  it("유형별 판매량과 매출을 더한다. 회원 중고의 매출은 수수료다", async () => {
    const fresh = await addNew(book);
    await confirmed(fresh, { quantity: 2, unit_price: 18000, point_used: 5000 });
    await confirmed(fresh, { unit_price: 17000 });
    await confirmed(await addBuybackBook(book), { unit_price: 9000 });
    await settle(await confirmed(await addMemberBook(book), { unit_price: 8000, discount_amount: 1000 }), 700);
    await settle(await confirmed(await addMemberBook(book), { unit_price: 5555 }), 555);

    const res = await report("2026-12-01", "2026-12-31");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      from: "2026-12-01",
      to: "2026-12-31",
      sales: [
        { type: "NEW", quantity: 3, revenue: 53000 },
        { type: "BUYBACK", quantity: 1, revenue: 9000 },
        { type: "MEMBER", quantity: 2, revenue: 1255 },
      ],
      totalQuantity: 6,
      totalRevenue: 63255,
    });
  });

  it("판매가 없으면 모두 0이다", async () => {
    const { body } = await report("2026-12-01", "2026-12-31");
    expect(body.sales.map((row: { quantity: number; revenue: number }) => [row.quantity, row.revenue])).toEqual([
      [0, 0], [0, 0], [0, 0],
    ]);
    expect(body).toMatchObject({ totalQuantity: 0, totalRevenue: 0 });
  });

  it.each(["ORDERED", "CANCELED", "RETURN_REQUESTED", "DISPUTED", "REFUNDED"])("%s 상품은 세지 않는다", async (status) => {
    await confirmed(await addNew(book), { status });
    expect((await report("2026-12-01", "2026-12-31")).body.totalQuantity).toBe(0);
  });

  it.each([
    ["2026-12-09T23:59:59", 0],
    ["2026-12-10T00:00:00", 1],
    ["2026-12-11T23:59:59", 1],
    ["2026-12-12T00:00:00", 0],
  ])("한국 시각 %s에 확정하면 %d권이다 (12월 10일~11일)", async (at, quantity) => {
    await confirmed(await addNew(book), {}, at);
    expect((await report("2026-12-10", "2026-12-11")).body.totalQuantity).toBe(quantity);
  });

  it("하루만 조회할 수 있다", async () => {
    await confirmed(await addNew(book));
    expect((await report("2026-12-10", "2026-12-10")).body.totalQuantity).toBe(1);
  });

  it.each([
    [undefined, "2026-12-31"],
    ["2026-12-01", undefined],
    ["2026-02-30", "2026-12-31"],
    ["어제", "2026-12-31"],
    ["0001-01-01", "2026-12-31"],
    ["2026-12-01", "9999-12-31"],
  ])("날짜가 잘못되면 400이다 (%s ~ %s)", async (from, to) => {
    const res = await report(from, to);
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ code: "INVALID_INPUT", message: "날짜를 확인해 주세요." });
  });

  it("시작일이 종료일보다 늦으면 400이다", async () => {
    const res = await report("2026-12-02", "2026-12-01");
    expect(res.status).toBe(400);
    expect(res.body.message).toBe("시작일은 종료일보다 늦을 수 없습니다.");
  });

  it("관리자만 볼 수 있다", async () => {
    expect((await report("2026-12-01", "2026-12-31", cookie)).status).toBe(403);
    expect((await request(app).get("/api/admin/sales-reports")).status).toBe(401);
  });
});
