import bcrypt from "bcrypt";
import type { RowDataPacket } from "mysql2";
import request from "supertest";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.ts";
import { pool, withTransaction } from "../src/db.ts";
import { confirmDeliveredItems } from "../src/modules/orders/order-confirm.service.ts";
import * as points from "../src/modules/points/points.repository.ts";
import { calculateEarnedPoints } from "../src/modules/points/points.service.ts";
import { insertUser } from "../src/modules/users/users.repository.ts";
import { addBook, addBuybackBook, addMemberBook, addNew, insert, resetDb } from "./book-fixtures.ts";

vi.mock("../src/modules/points/points.repository.ts", async (original) => {
  const real = await original<typeof points>();
  return { ...real, insertPointHistory: vi.fn(real.insertPointHistory) };
});

const password = "Test1234!";
const passwordHash = await bcrypt.hash(password, 4);
const insertHistory = vi.mocked(points.insertPointHistory);

let phone = 2000_0000;
let me: number;
let addressId: number;
let cookie: string;
let book: number;

const rows = async (sql: string, values: unknown[] = []) => (await pool.query<RowDataPacket[]>(sql, values))[0];
const one = async (sql: string, values: unknown[] = []): Promise<RowDataPacket> => (await rows(sql, values))[0]!;
const statusOf = async (id: number) => (await one("SELECT status FROM order_items WHERE id = ?", [id])).status;
const balance = async () => (await one("SELECT point_balance AS n FROM users WHERE id = ?", [me])).n;
const earned = () => rows("SELECT amount FROM point_histories WHERE reason = 'PURCHASE' ORDER BY id");
const post = (path: string, body: object = {}, who = cookie) => request(app).post(path).set("Cookie", who).send(body);
const get = (path: string, who = cookie) => request(app).get(path).set("Cookie", who);
const confirm = (id: number | string, who = cookie) => post(`/api/order-items/${id}/confirm`, {}, who);
const setItem = (id: number, status: string) => pool.query("UPDATE order_items SET status = ? WHERE id = ?", [status, id]);
const deliveredAgo = (id: number, seconds: number) =>
  pool.query(
    `UPDATE deliveries d JOIN order_items oi ON oi.delivery_id = d.id
        SET d.delivered_at = NOW() - INTERVAL 7 DAY - INTERVAL ? SECOND WHERE oi.id = ?`,
    [seconds, id],
  );

async function login(email: string, nickname: string): Promise<[number, string]> {
  const id = await withTransaction((conn) =>
    insertUser(conn, {
      email, passwordHash, name: "김회원", nickname, phone: `010${++phone}`,
      birthDate: "2000-01-02", role: "USER", pointBalance: 30000,
    }),
  );
  const res = await request(app).post("/api/auth/login").send({ email, password });
  return [id, res.headers["set-cookie"]![0]!.split(";")[0]!];
}

// 결제한 주문을 만들고 배송 상태를 바꾼다. 주문 번호와, 상품 순서대로 주문 상품 번호를 돌려준다.
async function order(lines: [productId: number, quantity: number][], { point = 0, delivery = "DELIVERED" } = {}) {
  const items = lines.map(([productId, quantity]) => ({ productId, quantity }));
  const { body } = await post("/api/orders", { items, addressId, recipient: "이수령", phone: "0212345678", point });
  if (body.status !== "PAID") await post(`/api/orders/${body.id}/pay`, { paymentKey: `mock-card-${body.orderNo}` });
  await pool.query("UPDATE deliveries SET status = ?, delivered_at = IF(? = 'DELIVERED', NOW(), NULL) WHERE order_id = ?", [
    delivery, delivery, body.id,
  ]);
  const ordered = await rows("SELECT id, product_id FROM order_items WHERE order_id = ?", [body.id]);
  return { id: body.id as number, items: lines.map(([id]) => ordered.find((row) => row.product_id === id)!.id as number) };
}

beforeEach(async () => {
  await resetDb();
  [me, cookie] = await login("confirm@example.com", "확정왕");
  addressId = await insert("addresses", {
    user_id: me, recipient: "김수령", phone: "01012345678", zipcode: "00101", address: "달빛로 1", address_detail: "101호",
  });
  book = await addBook("달빛 서점");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.mocked(console.error).mockRestore();
  insertHistory.mockClear();
});
afterAll(() => pool.end());

describe("적립금 계산 (FR-PO-06)", () => {
  const earn = (price: number, quantity = 1, pointUsed = 0, sellerId: number | null = null) =>
    calculateEarnedPoints({ price, quantity, pointUsed, sellerId });

  it("3%를 주고 1원 미만은 버린다", () => {
    expect([33, 34, 66, 67, 9999, 10000, 10033, 10034].map((price) => earn(price))).toEqual([0, 1, 1, 2, 299, 300, 300, 301]);
  });

  it("수량을 곱한 금액에서 사용한 적립금을 뺀다", () => {
    expect([earn(8100, 2, 1291), earn(5000, 1, 5000), earn(5000, 1, 4967), earn(5000, 1, 4966)]).toEqual([447, 0, 0, 1]);
  });

  it("회원 중고에는 적립하지 않는다", () => {
    expect(earn(10000, 1, 0, 7)).toBe(0);
  });
});

describe("구매확정 (FR-PO-05)", () => {
  it("고른 상품만 확정하고, 배송비를 뺀 금액의 3%를 준다", async () => {
    const second = await addBook("바다 여행");
    const { id, items: [first, other] } = await order([[await addNew(book, "ON_SALE", 9000), 1], [await addNew(second, "ON_SALE", 5000), 1]]);
    const detail = async () => (await get(`/api/orders/${id}`)).body.groups[0].items;
    expect((await detail())[0]).toMatchObject({ status: "DELIVERED", canConfirm: true, canReturn: true, earnedPoint: 270 });

    const res = await confirm(first!);
    expect([res.status, res.body]).toEqual([200, { earnedPoint: 270 }]);
    expect(await balance()).toBe(30270);
    expect((await detail())[0]).toMatchObject({ status: "CONFIRMED", canConfirm: false, canReturn: false, earnedPoint: 270 });
    expect((await detail())[1]).toMatchObject({ status: "DELIVERED", canConfirm: true });
    expect((await one("SELECT confirmed_at FROM order_items WHERE id = ?", [first])).confirmed_at).not.toBeNull();
    expect(await statusOf(other!)).toBe("ORDERED");
  });

  it("적립금을 쓴 주문은 상품마다 나눈 사용분을 빼고 적립한다", async () => {
    const second = await addBook("바다 여행");
    const { items } = await order(
      [[await addNew(book, "ON_SALE", 8100), 2], [await addNew(second, "ON_SALE", 8900), 1]], { point: 2000 },
    );
    for (const item of items) await confirm(item);
    expect(await earned()).toEqual([{ amount: 447 }, { amount: 245 }]); // (16,200 - 1,291) × 3%, (8,900 - 709) × 3%
    expect(await balance()).toBe(28692);
  });

  it("직매입 중고는 적립하고, 회원 중고는 확정만 한다", async () => {
    const [seller] = await login("seller@example.com", "판매자");
    const buyback = await addBuybackBook(book, { price: 7000 });
    const member = await addMemberBook(book, { seller_id: seller, price: 6000 });
    const { items } = await order([[buyback, 1], [member, 1]]);
    expect((await confirm(items[0]!)).body).toEqual({ earnedPoint: 210 });
    expect((await confirm(items[1]!)).body).toEqual({ earnedPoint: 0 });
    expect(await statusOf(items[1]!)).toBe("CONFIRMED");
    expect(await earned()).toEqual([{ amount: 210 }]);
  });

  it("두 번 누르거나 동시에 눌러도 한 번만 적립한다", async () => {
    const { items: [item] } = await order([[await addNew(book, "ON_SALE", 10000), 1]]);
    const results = await Promise.all(Array.from({ length: 5 }, () => confirm(item!)));
    expect(results.map((res) => res.status).sort()).toEqual([200, 409, 409, 409, 409]);
    const again = await confirm(item!);
    expect(again.body).toEqual({ code: "NOT_CONFIRMABLE", message: "이미 구매확정한 상품입니다." });
    expect([await balance(), (await earned()).length]).toEqual([30300, 1]);
  });

  it("배송완료 전에는 확정할 수 없다", async () => {
    for (const delivery of ["READY", "SHIPPED", "SHIPPING"]) {
      const { items: [item] } = await order([[await addNew(await addBook(delivery)), 1]], { delivery });
      const res = await confirm(item!);
      expect([res.status, res.body.message]).toEqual([409, "배송이 완료된 뒤 구매확정할 수 있습니다."]);
    }
    expect(await earned()).toEqual([]);
  });

  it("반품, 분쟁, 취소, 환불 상태에서는 확정할 수 없다", async () => {
    const { items: [item] } = await order([[await addNew(book), 1]]);
    for (const status of ["RETURN_REQUESTED", "DISPUTED", "CANCELED", "REFUNDED"]) {
      await setItem(item!, status);
      expect((await confirm(item!)).status).toBe(409);
      expect(await statusOf(item!)).toBe(status);
    }
    expect(await balance()).toBe(30000);
  });

  it("확정한 상품은 반품을 요청할 수 없다", async () => {
    const { items: [item] } = await order([[await addNew(book), 1]]);
    await confirm(item!);
    const res = await post(`/api/order-items/${item}/return-requests`, { reason: "CHANGE_OF_MIND", detail: "생각이 바뀌었어요." });
    expect(res.status).toBe(409);
    expect(await statusOf(item!)).toBe("CONFIRMED");
  });

  it("구매확정과 반품 요청이 동시에 오면 하나만 처리한다", async () => {
    const { items: [item] } = await order([[await addNew(book, "ON_SALE", 10000), 1]]);
    const results = await Promise.all([
      confirm(item!),
      post(`/api/order-items/${item}/return-requests`, { reason: "CHANGE_OF_MIND", detail: "생각이 바뀌었어요." }),
    ]);
    expect(results.filter((res) => res.status < 300)).toHaveLength(1);
    expect(await balance()).toBe((await statusOf(item!)) === "CONFIRMED" ? 30300 : 30000);
  });

  it("로그인하지 않았거나 내 주문이 아니면 확정할 수 없다", async () => {
    const { items: [item] } = await order([[await addNew(book), 1]]);
    const [, other] = await login("other@example.com", "다른회원");
    expect((await request(app).post(`/api/order-items/${item}/confirm`)).status).toBe(401);
    expect((await confirm(item!, other)).status).toBe(404);
    expect((await confirm(999999)).status).toBe(404);
    expect((await confirm("abc")).status).toBe(400);
    expect(await statusOf(item!)).toBe("ORDERED");
  });

  it("적립금을 주지 못하면 구매확정도 되돌린다", async () => {
    const { items: [item] } = await order([[await addNew(book), 1]]);
    insertHistory.mockRejectedValueOnce(new Error("저장 실패"));
    expect((await confirm(item!)).status).toBe(500);
    expect([await statusOf(item!), await balance()]).toEqual(["ORDERED", 30000]);
  });
});

describe("7일 자동 확정 (FR-PO-05)", () => {
  const deliver = async (title: string, secondsPast: number) => {
    const { items: [item] } = await order([[await addNew(await addBook(title), "ON_SALE", 10000), 1]]);
    await deliveredAgo(item!, secondsPast);
    return item!;
  };

  it("배송완료 후 7일이 지난 상품만 확정하고, 다시 실행해도 한 번만 적립한다", async () => {
    const [past, notYet] = [await deliver("지난 책", 5), await deliver("아직인 책", -60)];
    await confirmDeliveredItems();
    await confirmDeliveredItems();
    expect([await statusOf(past), await statusOf(notYet)]).toEqual(["CONFIRMED", "ORDERED"]);
    expect([await balance(), (await earned()).length]).toEqual([30300, 1]);
  });

  it("처리 중인 반품이나 분쟁이 있으면 확정하지 않고, 거절되면 확정한다", async () => {
    const [returning, disputed] = [await deliver("반품 책", 60), await deliver("분쟁 책", 60)];
    await setItem(returning, "RETURN_REQUESTED");
    await setItem(disputed, "DISPUTED");
    await confirmDeliveredItems();
    expect([await statusOf(returning), await statusOf(disputed)]).toEqual(["RETURN_REQUESTED", "DISPUTED"]);
    await setItem(returning, "ORDERED");
    await confirmDeliveredItems();
    expect(await statusOf(returning)).toBe("CONFIRMED");
  });

  it("하나가 실패해도 나머지는 확정하고, 실패한 상품은 다음에 다시 한다", async () => {
    const [first, second] = [await deliver("첫째 책", 60), await deliver("둘째 책", 60)];
    insertHistory.mockRejectedValueOnce(new Error("저장 실패"));
    await confirmDeliveredItems();
    expect([await statusOf(first), await statusOf(second)]).toEqual(["ORDERED", "CONFIRMED"]);
    expect(console.error).toHaveBeenCalledOnce();
    await confirmDeliveredItems();
    expect([await statusOf(first), await balance()]).toEqual(["CONFIRMED", 30600]);
  });
});

describe("적립금 내역 (FR-PO-06, FR-UM-09)", () => {
  it("잔액과 최근 내역부터 보여주고, 결제한 주문만 주문 번호를 알려준다", async () => {
    const { id, items: [item] } = await order([[await addNew(book, "ON_SALE", 10000), 1]], { point: 1000 });
    await confirm(item!);
    const { body } = await get("/api/point-histories");
    expect(body).toMatchObject({ balance: 29270, total: 2, page: 1, pageSize: 20 });
    expect(body.histories).toEqual([
      { id: expect.any(Number), amount: 270, reason: "PURCHASE", orderId: id, orderNo: expect.any(String), createdAt: expect.any(String) },
      { id: expect.any(Number), amount: -1000, reason: "USE", orderId: id, orderNo: expect.any(String), createdAt: expect.any(String) },
    ]);
    await pool.query("UPDATE orders SET status = 'FAILED' WHERE id = ?", [id]);
    expect((await get("/api/point-histories")).body.histories[0]).toMatchObject({ orderId: null, orderNo: null });
  });

  it("20개씩 나누고, 내 내역만 보여준다", async () => {
    await pool.query("INSERT INTO point_histories (user_id, amount, reason) VALUES ?", [
      Array.from({ length: 21 }, (_, i) => [me, i + 1, "SIGNUP"]),
    ]);
    const [, other] = await login("other@example.com", "다른회원");
    const amounts = async (page: string) =>
      (await get(`/api/point-histories?page=${page}`)).body.histories.map((history: { amount: number }) => history.amount);
    expect([(await amounts("1")).length, await amounts("2"), (await amounts("abc")).length]).toEqual([20, [1], 20]);
    expect((await get("/api/point-histories", other)).body).toMatchObject({ total: 0, histories: [] });
    expect((await request(app).get("/api/point-histories")).status).toBe(401);
  });
});
