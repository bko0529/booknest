import bcrypt from "bcrypt";
import type { RowDataPacket } from "mysql2";
import request from "supertest";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.ts";
import { pool, withTransaction } from "../src/db.ts";
import * as payment from "../src/external/payment.ts";
import { ship } from "../src/modules/deliveries/deliveries.service.ts";
import { insertUser } from "../src/modules/users/users.repository.ts";
import { addBook, addBuybackBook, addMemberBook, addNew, insert, resetDb } from "./book-fixtures.ts";

vi.mock("../src/external/payment.ts", async (original) => {
  const real = await original<typeof payment>();
  return { ...real, refundPayment: vi.fn(real.refundPayment) };
});

const password = "Test1234!";
const passwordHash = await bcrypt.hash(password, 4);
const refund = vi.mocked(payment.refundPayment);
const tracking = { carrier: "CJ대한통운", trackingNo: "1234567890" } as const;
let me: number;
let addressId: number;
let cookie: string;
let book: number;

const rows = async (sql: string, values: unknown[] = []) => (await pool.query<RowDataPacket[]>(sql, values))[0];
const product = async (id: number) => (await rows("SELECT status, stock FROM products WHERE id = ?", [id]))[0];
const balance = async () => (await rows("SELECT point_balance AS n FROM users WHERE id = ?", [me]))[0]!.n;
const delivery = async (orderId: number) =>
  (await rows("SELECT id, status, shipping_fee FROM deliveries WHERE order_id = ? ORDER BY id", [orderId]))[0]!;
const itemOf = async (orderId: number, productId: number): Promise<RowDataPacket> =>
  (await rows("SELECT * FROM order_items WHERE order_id = ? AND product_id = ?", [orderId, productId]))[0]!;

const get = (path: string) => request(app).get(path).set("Cookie", cookie);
const post = (path: string, body: object = {}) => request(app).post(path).set("Cookie", cookie).send(body);
const cancel = (id: number) => post(`/api/order-items/${id}/cancel`);
const preview = (id: number) => get(`/api/order-items/${id}/cancel-preview`);

async function buy(lines: [productId: number, quantity: number][], point = 0): Promise<number> {
  const items = lines.map(([productId, quantity]) => ({ productId, quantity }));
  const { body } = await post("/api/orders", { items, addressId, recipient: "이수령", phone: "0212345678", point });
  if (body.status !== "PAID") {
    const paid = await post(`/api/orders/${body.id}/pay`, { paymentKey: `mock-card-${body.orderNo}` });
    expect(paid.body.status).toBe("PAID");
  }
  return body.id;
}

beforeEach(async () => {
  await resetDb();
  me = await withTransaction((conn) =>
    insertUser(conn, {
      email: "cancel@example.com", passwordHash, name: "김회원", nickname: "취소왕", phone: "01011112222",
      birthDate: "2000-01-02", role: "USER", pointBalance: 30000,
    }),
  );
  addressId = await insert("addresses", {
    user_id: me, recipient: "김수령", phone: "01012345678", zipcode: "00101", address: "달빛로 1", address_detail: "101호",
  });
  const res = await request(app).post("/api/auth/login").send({ email: "cancel@example.com", password });
  cookie = res.headers["set-cookie"]![0]!.split(";")[0]!;
  book = await addBook("달빛 서점");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.mocked(console.error).mockRestore();
  refund.mockClear();
});
afterAll(() => pool.end());

describe("구매 취소 (FR-PO-03)", () => {
  it("일부를 취소하면 미리 본 금액대로 환불하고 재고와 적립금을 돌려준다", async () => {
    const a = await addNew(book, "ON_SALE", 8100);
    const b = await addBuybackBook(book, { price: 8900 });
    const orderId = await buy([[a, 2], [b, 1]], 2000);
    const { id } = await itemOf(orderId, a);

    const amounts = {
      itemsAmount: 16200, discountDeduction: 0, shippingRefund: 0, shippingDeduction: 2500, refundPoint: 1291,
      refundAmount: 12409,
    };
    expect((await preview(id)).body).toEqual({ orderId, title: "달빛 서점", quantity: 2, ...amounts });
    expect(refund).not.toHaveBeenCalled();
    const res = await cancel(id);
    expect([res.status, res.body]).toEqual([200, amounts]);

    const { order_no: orderNo } = (await rows("SELECT order_no FROM orders WHERE id = ?", [orderId]))[0]!;
    expect(refund).toHaveBeenCalledExactlyOnceWith({
      paymentKey: `mock-card-${orderNo}`, amount: 12409, requestId: `cancel-${id}`,
    });
    expect(await itemOf(orderId, a)).toMatchObject({ status: "CANCELED", refund_amount: 12409, refund_point: 1291 });
    expect(await itemOf(orderId, b)).toMatchObject({ status: "ORDERED", refund_amount: null });
    expect(await delivery(orderId)).toMatchObject({ status: "READY", shipping_fee: 2500 });
    expect(await product(a)).toEqual({ status: "ON_SALE", stock: 10 });
    expect(await product(b)).toMatchObject({ status: "SOLD" });
    expect(await balance()).toBe(30000 - 2000 + 1291);
    const [history] = await rows("SELECT amount, reason, order_id FROM point_histories ORDER BY id DESC LIMIT 1");
    expect(history).toEqual({ amount: 1291, reason: "RESTORE", order_id: orderId });

    const detail = (await get(`/api/orders/${orderId}`)).body;
    expect(detail.groups[0].items[0]).toMatchObject({ status: "CANCELED", refundAmount: 12409, refundPoint: 1291 });
  });

  it("모두 취소하면 낸 돈과 적립금을 전부 돌려주고 배송도 취소한다", async () => {
    const a = await addNew(book, "ON_SALE", 8100);
    const b = await addBuybackBook(book, { price: 8900 });
    const orderId = await buy([[a, 2], [b, 1]], 2000);
    await cancel((await itemOf(orderId, a)).id);
    await pool.query("UPDATE deliveries SET status = 'PREPARING'");
    expect((await cancel((await itemOf(orderId, b)).id)).body).toMatchObject({ shippingRefund: 2500, refundPoint: 709 });
    const [sum] = await rows("SELECT SUM(refund_amount) AS amount, SUM(refund_point) AS point FROM order_items");
    expect([Number(sum!.amount), Number(sum!.point)]).toEqual([23100, 2000]);
    expect(await balance()).toBe(30000);
    expect(await delivery(orderId)).toMatchObject({ status: "CANCELED", shipping_fee: 0 });
    expect(await product(b)).toMatchObject({ status: "ON_SALE" });
  });

  it("적립금만으로 산 주문은 결제 API를 부르지 않고 모두 적립금으로 돌려준다", async () => {
    const a = await addNew(book, "ON_SALE", 1000);
    const b = await addBuybackBook(book, { price: 19500 });
    const orderId = await buy([[a, 1], [b, 1]], 20500);
    // 상품 금액 1,000원보다 뺄 배송비가 커서 돌려줄 것이 없다.
    expect((await cancel((await itemOf(orderId, a)).id)).body).toMatchObject({ refundAmount: 0, refundPoint: 0 });
    expect((await cancel((await itemOf(orderId, b)).id)).body).toMatchObject({ refundAmount: 0, refundPoint: 20500 });
    expect(refund).not.toHaveBeenCalled();
    expect(await balance()).toBe(30000);
  });

  it("회원 중고를 취소하면 다시 판매하고, 다른 배송에는 영향을 주지 않는다", async () => {
    const fresh = await addNew(book, "ON_SALE", 8000);
    const member = await addMemberBook(book, { price: 9000, shipping_fee: 3000 });
    const orderId = await buy([[fresh, 1], [member, 1]]);
    expect((await cancel((await itemOf(orderId, member)).id)).body).toMatchObject({ shippingRefund: 3000, refundAmount: 12000 });
    expect(await product(member)).toMatchObject({ status: "ON_SALE" });
    expect(await rows("SELECT status, shipping_fee FROM deliveries ORDER BY id")).toEqual([
      { status: "READY", shipping_fee: 2500 }, { status: "CANCELED", shipping_fee: 0 },
    ]);
  });

  it("품절된 책을 취소하면 다시 판매하고, 판매 중지한 책은 재고만 늘린다", async () => {
    const [soldOut, stopped] = [await addNew(book), await addNew(await addBook("다른 책"))];
    const orderId = await buy([[soldOut, 10], [stopped, 1]]);
    expect(await product(soldOut)).toEqual({ status: "SOLD_OUT", stock: 0 });
    await pool.query("UPDATE products SET status = 'STOPPED' WHERE id = ?", [stopped]);
    for (const id of [soldOut, stopped]) expect((await cancel((await itemOf(orderId, id)).id)).status).toBe(200);
    expect(await product(soldOut)).toEqual({ status: "ON_SALE", stock: 10 });
    expect(await product(stopped)).toEqual({ status: "STOPPED", stock: 10 });
  });

  it("발송한 뒤에는 취소할 수 없다고 안내한다", async () => {
    const orderId = await buy([[await addNew(book), 1]]);
    const [item] = await rows("SELECT id FROM order_items WHERE order_id = ?", [orderId]);
    for (const status of ["SHIPPED", "SHIPPING", "DELIVERED"]) {
      await pool.query("UPDATE deliveries SET status = ? WHERE order_id = ?", [status, orderId]);
      for (const res of [await preview(item!.id), await cancel(item!.id)]) {
        expect([res.status, res.body.code]).toEqual([409, "ALREADY_SHIPPED"]);
        expect(res.body.message).toContain("반품");
      }
    }
    expect(refund).not.toHaveBeenCalled();
  });

  it("다른 회원의 상품, 결제하지 않은 주문, 비회원은 취소할 수 없다", async () => {
    const orderId = await buy([[await addNew(book), 1]]);
    const [item] = await rows("SELECT id FROM order_items WHERE order_id = ?", [orderId]);
    await pool.query("UPDATE orders SET status = 'PENDING'");
    expect((await cancel(item!.id)).status).toBe(404);
    await pool.query("UPDATE orders SET status = 'PAID', user_id = (SELECT id FROM users WHERE nickname = '독서왕')");
    for (const res of [await preview(item!.id), await cancel(item!.id), await cancel(999999)]) expect(res.status).toBe(404);
    expect((await post("/api/order-items/abc/cancel")).status).toBe(400);
    cookie = "";
    expect((await cancel(item!.id)).status).toBe(401);
  });
});

describe("동시에 요청할 때 (FR-PO-03)", () => {
  it("여러 번 눌러도 한 번만 환불한다", async () => {
    const id = await addNew(book, "ON_SALE", 8000);
    const orderId = await buy([[id, 3]], 1000);
    const item = await itemOf(orderId, id);
    const results = await Promise.all([1, 2, 3, 4].map(() => cancel(item.id)));
    expect(results.map((res) => res.status).sort()).toEqual([200, 409, 409, 409]);
    expect(refund).toHaveBeenCalledTimes(1);
    expect(await product(id)).toMatchObject({ stock: 10 });
    expect(await balance()).toBe(30000);
  });

  it("한 배송의 상품을 동시에 취소해도 낸 돈만큼만 돌려준다", async () => {
    const [a, b] = [await addNew(book, "ON_SALE", 12000), await addBuybackBook(book, { price: 9000 })];
    const orderId = await buy([[a, 1], [b, 1]]);
    const ids = [(await itemOf(orderId, a)).id, (await itemOf(orderId, b)).id];
    for (const res of await Promise.all(ids.map(cancel))) expect(res.status).toBe(200);
    const [sum] = await rows("SELECT SUM(refund_amount) AS amount FROM order_items");
    expect(Number(sum!.amount)).toBe(21000);
    expect(await delivery(orderId)).toMatchObject({ status: "CANCELED", shipping_fee: 0 });
  });

  it("발송과 겹치면 먼저 처리된 것만 반영한다", async () => {
    for (let i = 0; i < 5; i++) {
      const orderId = await buy([[await addNew(await addBook(`책 ${i}`)), 1]]);
      const [item] = await rows("SELECT id FROM order_items WHERE order_id = ?", [orderId]);
      const { id } = await delivery(orderId);
      const [canceled, shipped] = await Promise.all([
        cancel(item!.id).then((res) => res.status === 200),
        ship(id, tracking, [item!.id]).then(() => true, () => false),
      ]);
      expect(canceled).toBe(!shipped);
      expect((await delivery(orderId)).status).toBe(shipped ? "SHIPPED" : "CANCELED");
    }
  });
});

describe("환불 API 실패 (FR-ES-08)", () => {
  const failure = new Error("연결 실패");

  it("취소를 없던 일로 하고, 다시 시도하면 취소된다", async () => {
    const [a, b] = [await addNew(book, "ON_SALE", 16000), await addBuybackBook(book, { price: 9000 })];
    const orderId = await buy([[a, 1], [b, 1]], 1000);
    const item = await itemOf(orderId, a);
    refund.mockRejectedValueOnce(failure);
    expect((await cancel(item.id)).status).toBe(500);
    expect(await itemOf(orderId, a)).toEqual(item);
    expect(await delivery(orderId)).toMatchObject({ status: "READY", shipping_fee: 0 });
    expect(await product(a)).toMatchObject({ stock: 9 });
    expect(await balance()).toBe(29000);
    expect((await cancel(item.id)).status).toBe(200);
    expect(await product(a)).toMatchObject({ stock: 10 });
  });

  it("그사이 나머지 상품을 발송했으면 취소를 유지하고 환불을 확인하도록 기록한다", async () => {
    const [a, b] = [await addNew(book, "ON_SALE", 16000), await addBuybackBook(book, { price: 9000 })];
    const orderId = await buy([[a, 1], [b, 1]]);
    const [item, other] = [await itemOf(orderId, a), await itemOf(orderId, b)];
    refund.mockImplementationOnce(async () => {
      await ship((await delivery(orderId)).id, tracking, [other.id]);
      throw failure;
    });
    const res = await cancel(item.id);
    expect([res.status, res.body.code]).toEqual([503, "REFUND_DELAYED"]);
    expect(await itemOf(orderId, a)).toMatchObject({ status: "CANCELED" });
    expect(await delivery(orderId)).toMatchObject({ status: "SHIPPED" });
    expect(await product(a)).toMatchObject({ stock: 10 });
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining(`주문 상품: ${item.id}`), expect.any(Error));
  });
});
