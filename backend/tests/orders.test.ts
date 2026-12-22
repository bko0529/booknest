import bcrypt from "bcrypt";
import type { RowDataPacket } from "mysql2";
import request from "supertest";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.ts";
import { pool, withTransaction } from "../src/db.ts";
import * as payment from "../src/external/payment.ts";
import { createOrder, expireOrders, payOrder } from "../src/modules/orders/orders.service.ts";
import { insertUser } from "../src/modules/users/users.repository.ts";
import { addBook, addBuybackBook, addMemberBook, addNew, insert, resetDb } from "./book-fixtures.ts";

vi.mock("../src/external/payment.ts", async (original) => {
  const real = await original<typeof payment>();
  return { confirmPayment: vi.fn(real.confirmPayment), cancelPayment: vi.fn(real.cancelPayment) };
});

const password = "Test1234!";
const passwordHash = await bcrypt.hash(password, 4);
const confirm = vi.mocked(payment.confirmPayment);
const cancel = vi.mocked(payment.cancelPayment);
let me: number;
let addressId: number;
let cookie: string;
let book: number;
let count = 0;

async function addUser(pointBalance = 0): Promise<{ id: number; addressId: number; email: string }> {
  const n = String(++count).padStart(8, "0");
  const email = `order${n}@example.com`;
  const id = await withTransaction((conn) =>
    insertUser(conn, {
      email, passwordHash, name: "김회원", nickname: `회원${count}`, phone: `011${n}`,
      birthDate: "2000-01-02", role: "USER", pointBalance,
    }),
  );
  const address = {
    user_id: id, recipient: "김수령", phone: "01012345678", zipcode: "00101", address: "달빛로 1", address_detail: "101호",
  };
  return { id, addressId: await insert("addresses", address), email };
}

const rows = async (sql: string, values: unknown[] = []) => (await pool.query<RowDataPacket[]>(sql, values))[0];
const product = async (id: number) =>
  (await rows("SELECT status, stock, held_by FROM products WHERE id = ?", [id]))[0]!;
const balance = async (id = me) => (await rows("SELECT point_balance AS n FROM users WHERE id = ?", [id]))[0]!.n;
const orderStatus = async (id: number) => (await rows("SELECT status FROM orders WHERE id = ?", [id]))[0]!.status;
const items = (...ids: number[]) => ids.map((productId) => ({ productId, quantity: 1 }));

const post = (path: string, body: object = {}) => request(app).post(path).set("Cookie", cookie).send(body);
const order = (lines: object[], changes: object = {}) =>
  post("/api/orders", { items: lines, addressId, recipient: "이수령", phone: "02-123-4567", ...changes });
const pay = (o: { id: number; orderNo: string }, method = "card") =>
  post(`/api/orders/${o.id}/pay`, { paymentKey: `mock-${method}-${o.orderNo}` });
// 다른 회원으로 바로 주문한다.
const orderAs = (user: { id: number; addressId: number }, lines: { productId: number; quantity: number }[], point = 0) =>
  createOrder(user.id, { items: lines, point, addressId: user.addressId, recipient: "수령", phone: "01000000000", deliveryMessage: null });
const expire = (id: number) => pool.query("UPDATE orders SET expires_at = NOW() - INTERVAL 1 SECOND WHERE id = ?", [id]);

beforeEach(async () => {
  await resetDb();
  const user = await addUser(5000);
  me = user.id;
  addressId = user.addressId;
  const res = await request(app).post("/api/auth/login").send({ email: user.email, password });
  cookie = res.headers["set-cookie"]![0]!.split(";")[0]!;
  book = await addBook("달빛 서점");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.mocked(console.error).mockRestore();
  confirm.mockClear();
  cancel.mockClear();
});
afterAll(() => pool.end());

describe("주문 생성 (FR-OR-08, FR-OR-09, FR-OR-10)", () => {
  it("재고와 적립금을 먼저 빼고, 중고 상품을 잡고, 보내는 사람별 배송으로 나눈다", async () => {
    const fresh = await addNew(book, "ON_SALE", 8100);
    const member = await addMemberBook(book, { price: 8900, shipping_fee: 3000 });
    const res = await order([{ productId: fresh, quantity: 2 }, ...items(member)], {
      point: 2000, deliveryMessage: " 문 앞 ", payAmount: 1,
    });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id: expect.any(Number), orderNo: expect.stringMatching(/^\d{8}-[0-9A-F]{10}$/),
      status: "PENDING", payAmount: 28600, paymentMethod: null,
    });
    expect(await product(fresh)).toEqual({ status: "ON_SALE", stock: 8, held_by: null });
    expect(await product(member)).toEqual({ status: "HELD", stock: null, held_by: me });
    expect(await balance()).toBe(3000);
    expect(
      await rows(
        `SELECT items_amount, shipping_amount, point_used, recipient, recipient_phone, zipcode, address, delivery_message,
                TIMESTAMPDIFF(SECOND, NOW(), expires_at) BETWEEN 590 AND 600 AS ten FROM orders`,
      ),
    ).toEqual([
      {
        items_amount: 25100, shipping_amount: 5500, point_used: 2000, recipient: "이수령", recipient_phone: "021234567",
        zipcode: "00101", address: "달빛로 1 101호", delivery_message: "문 앞", ten: 1,
      },
    ]);
    expect(
      await rows(
        `SELECT d.seller_id IS NULL AS booknest, d.shipping_fee, oi.product_id, oi.quantity, oi.unit_price, oi.point_used
           FROM order_items oi JOIN deliveries d ON d.id = oi.delivery_id ORDER BY oi.id`,
      ),
    ).toEqual([
      { booknest: 1, shipping_fee: 2500, product_id: fresh, quantity: 2, unit_price: 8100, point_used: 1291 },
      { booknest: 0, shipping_fee: 3000, product_id: member, quantity: 1, unit_price: 8900, point_used: 709 },
    ]);
  });

  it("살 수 없는 상품이 하나라도 있으면 아무것도 바꾸지 않는다", async () => {
    const fresh = await addNew(book);
    const sold = await addMemberBook(book, { status: "SOLD" });
    const res = await order(items(fresh, sold), { point: 1000 });
    expect([res.status, res.body.message]).toEqual([409, "달빛 서점: 판매 완료된 상품입니다."]);
    expect((await order(items(fresh), { point: 5100 })).body.code).toBe("POINT_NOT_ENOUGH");
    expect((await order([{ productId: fresh, quantity: 11 }])).status).toBe(409);
    expect((await product(fresh)).stock).toBe(10);
    expect(await balance()).toBe(5000);
    expect(await rows("SELECT id FROM orders")).toEqual([]);
  });

  it("입력 값이 잘못되면 400, 내 배송지가 아니면 404, 비회원은 401을 돌려준다", async () => {
    const fresh = await addNew(book);
    const wrong = [
      { items: [] }, { items: [...items(fresh), ...items(fresh)] }, { items: [{ productId: fresh, quantity: 0 }] },
      { recipient: " " }, { phone: "123" }, { deliveryMessage: "가".repeat(51) }, { point: -1000 }, { addressId: null },
    ];
    for (const changes of wrong) expect((await order(items(fresh), changes)).status, JSON.stringify(changes)).toBe(400);
    expect((await order(items(fresh), { deliveryMessage: "가".repeat(50) })).status).toBe(201);
    expect((await order(items(fresh), { addressId: (await addUser()).addressId })).status).toBe(404);
    cookie = "";
    expect((await order(items(fresh))).status).toBe(401);
  });

  it("마지막 재고를 사면 품절이 되고, 되돌리면 다시 판매 중이 된다", async () => {
    const fresh = await addNew(book);
    const { body } = await order([{ productId: fresh, quantity: 10 }]);
    expect(await product(fresh)).toMatchObject({ status: "SOLD_OUT", stock: 0 });
    expect((await post(`/api/orders/${body.id}/cancel-payment`)).status).toBe(204);
    expect(await product(fresh)).toMatchObject({ status: "ON_SALE", stock: 10 });
  });
});

describe("같은 상품을 다시 결제 (FR-OR-08)", () => {
  it("이전 주문을 되돌리고 새로 진행한다. 상품이 겹치지 않는 주문은 그대로 둔다", async () => {
    const fresh = await addNew(book);
    const used = await addMemberBook(book);
    const other = await addMemberBook(book);
    const kept = (await order(items(other))).body;
    const first = (await order([{ productId: fresh, quantity: 10 }, ...items(used)], { point: 5000 })).body;
    // 결제하다 만 주문이 잡은 재고와 적립금도 구매 화면과 장바구니에서 쓸 수 있다고 보여준다.
    const preview = await request(app)
      .get("/api/order-previews").query({ items: `${fresh}:10,${used}:1`, point: "5000" }).set("Cookie", cookie);
    expect([preview.status, preview.body.pointBalance]).toEqual([200, 5000]);
    await insert("cart_items", { user_id: me, product_id: fresh, quantity: 10, price_when_added: 18000 });
    const cart = await request(app).get("/api/cart-items").set("Cookie", cookie);
    expect(cart.body.groups[0].items[0].status).toBe("AVAILABLE");

    const second = await order([{ productId: fresh, quantity: 10 }, ...items(used)], { point: 5000 });
    expect(second.status).toBe(201);
    expect(await orderStatus(first.id)).toBe("FAILED");
    expect(await orderStatus(kept.id)).toBe("PENDING");
    expect(await product(used)).toMatchObject({ status: "HELD", held_by: me });
    expect((await product(fresh)).stock).toBe(0);
    expect(await balance()).toBe(0);
  });
});

describe("결제 (FR-OR-09, FR-OR-10, FR-ES-04)", () => {
  it("성공하면 결제완료, 판매 완료로 바꾸고 산 상품만 장바구니에서 뺀다", async () => {
    const fresh = await addNew(book);
    const buyback = await addBuybackBook(book);
    const left = await addMemberBook(book);
    for (const id of [fresh, buyback, left]) {
      await insert("cart_items", { user_id: me, product_id: id, quantity: 1, price_when_added: 1000 });
    }
    const { body } = await order(items(fresh, buyback));
    const res = await pay(body, "transfer");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ...body, status: "PAID", paymentMethod: "계좌이체" });
    expect(confirm).toHaveBeenCalledWith({
      paymentKey: `mock-transfer-${body.orderNo}`, orderNo: body.orderNo, amount: body.payAmount,
    });
    expect(await product(buyback)).toMatchObject({ status: "SOLD", held_by: null });
    expect(await product(fresh)).toMatchObject({ status: "ON_SALE", stock: 9 });
    expect(await rows("SELECT product_id FROM cart_items")).toEqual([{ product_id: left }]);
    expect((await rows("SELECT paid_at IS NOT NULL AS paid FROM orders"))[0]!.paid).toBe(1);
    // 같은 요청이 또 와도 한 번만 결제하고, 결제한 주문은 취소되지 않는다.
    expect((await pay(body, "transfer")).status).toBe(200);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect((await post(`/api/orders/${body.id}/cancel-payment`)).body.code).toBe("ALREADY_PAID");
    expect((await request(app).get(`/api/orders/${body.id}`).set("Cookie", cookie)).body.status).toBe("PAID");
  });

  it("결제가 거절되면 모두 되돌린다", async () => {
    const fresh = await addNew(book);
    const used = await addMemberBook(book);
    const { body } = await order(items(fresh, used), { point: 3000 });
    const res = await pay(body, "reject");
    expect([res.status, res.body.code]).toEqual([409, "PAYMENT_FAILED"]);
    expect(await orderStatus(body.id)).toBe("FAILED");
    expect((await product(fresh)).stock).toBe(10);
    expect(await product(used)).toEqual({ status: "ON_SALE", stock: null, held_by: null });
    expect(await balance()).toBe(5000);
    // 이미 실패한 주문은 다시 결제하거나 되돌릴 수 없다.
    expect((await pay(body)).body.code).toBe("ORDER_CLOSED");
    expect((await post(`/api/orders/${body.id}/cancel-payment`)).status).toBe(204);
    expect((await product(fresh)).stock).toBe(10);
    expect(await balance()).toBe(5000);
  });

  it("결제 API의 답을 받지 못하면 되돌리고 결제 취소도 요청한다", async () => {
    const used = await addMemberBook(book);
    const { body } = await order(items(used));
    const res = await pay(body, "error");
    expect([res.status, res.body.code]).toEqual([503, "EXTERNAL_API_FAILED"]);
    expect(await orderStatus(body.id)).toBe("FAILED");
    expect((await product(used)).status).toBe("ON_SALE");
    expect(cancel).toHaveBeenCalledWith(`mock-error-${body.orderNo}`);
  });

  it("최종 결제 금액이 0원이면 결제 API를 부르지 않고 끝낸다", async () => {
    const free = await addMemberBook(book, { price: 5000, shipping_fee: 0 });
    const res = await order(items(free), { point: 5000 });
    expect(res.body).toMatchObject({ status: "PAID", payAmount: 0, paymentMethod: "적립금" });
    expect(confirm).not.toHaveBeenCalled();
    expect((await product(free)).status).toBe("SOLD");
    expect(await balance()).toBe(0);
  });

  it("결제하는 동안 주문이 만료되면 결제를 취소하고 안내한다", async () => {
    const used = await addMemberBook(book);
    const { body } = await order(items(used));
    confirm.mockImplementationOnce(async () => {
      await expire(body.id);
      await expireOrders();
      return { success: true, method: "신용카드" };
    });
    const res = await pay(body);
    expect([res.status, res.body.code]).toEqual([409, "ORDER_CLOSED"]);
    expect(await orderStatus(body.id)).toBe("FAILED");
    expect((await product(used)).status).toBe("ON_SALE");
    expect(cancel).toHaveBeenCalledWith(`mock-card-${body.orderNo}`);
  });

  it("결제 요청이 동시에 와도 한 번만 결제하고, 결제한 돈을 취소하지 않는다", async () => {
    const { body } = await order(items(await addMemberBook(book)));
    const results = await Promise.all(Array.from({ length: 5 }, () => pay(body)));
    expect(results.some((res) => res.status === 200)).toBe(true);
    expect(results.every((res) => res.status === 200 || res.body.code === "PAYMENT_IN_PROGRESS")).toBe(true);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(cancel).not.toHaveBeenCalled();
    expect(await orderStatus(body.id)).toBe("PAID");
  });

  it("다른 회원의 주문은 볼 수도, 결제할 수도, 취소할 수도 없다", async () => {
    const other = await orderAs(await addUser(), items(await addMemberBook(book)));
    expect((await request(app).get(`/api/orders/${other.id}`).set("Cookie", cookie)).status).toBe(404);
    expect((await pay(other)).status).toBe(404);
    expect((await post(`/api/orders/${other.id}/cancel-payment`)).status).toBe(404);
    expect(await orderStatus(other.id)).toBe("PENDING");
  });
});

describe("10분 만료 (FR-OR-08, FR-OR-09)", () => {
  it("시간이 지난 주문만 한 번 되돌린다", async () => {
    const fresh = await addNew(book);
    const used = await addMemberBook(book);
    const old = (await order(items(fresh), { point: 5000 })).body;
    const recent = (await order(items(used))).body;
    await expire(old.id);
    // 예약 작업이 돌기 전이라도 결제할 수 없다.
    expect((await pay(old)).body.code).toBe("ORDER_CLOSED");
    await Promise.all([expireOrders(), expireOrders()]);
    expect([await orderStatus(old.id), await orderStatus(recent.id)]).toEqual(["FAILED", "PENDING"]);
    expect((await product(fresh)).stock).toBe(10);
    expect(await balance()).toBe(5000);
    expect((await product(used)).status).toBe("HELD");
  });
});

describe("동시 주문 (FR-OR-08, FR-OR-09)", () => {
  const won = (results: PromiseSettledResult<unknown>[]) => results.filter((r) => r.status === "fulfilled").length;

  it("재고 1권인 새 책과 중고 상품 1개를 20명이 동시에 주문하면 한 명씩만 성공한다", async () => {
    const users = [];
    for (let i = 0; i < 20; i++) users.push(await addUser());
    const fresh = await addNew(book);
    await pool.query("UPDATE products SET stock = 1 WHERE id = ?", [fresh]);
    const used = await addMemberBook(book);
    for (const id of [fresh, used]) {
      const results = await Promise.allSettled(users.map((user) => orderAs(user, items(id))));
      expect(won(results)).toBe(1);
      for (const result of results) if (result.status === "rejected") expect(result.reason.status).toBe(409);
    }
    expect((await product(fresh)).stock).toBe(0);
  });

  it("같은 적립금으로 서로 다른 상품을 10번 동시에 주문하면 한 번만 성공한다", async () => {
    const user = await addUser(5000);
    const ids = [];
    for (let i = 0; i < 10; i++) ids.push(await addMemberBook(book));
    const results = await Promise.allSettled(ids.map((id) => orderAs(user, items(id), 5000)));
    expect(won(results)).toBe(1);
    expect(await balance(user.id)).toBe(0);
  });

  it("두 회원이 서로의 책과 같은 새 책을 순서를 바꿔 동시에 사도 멈추지 않는다", async () => {
    const [a, b] = [await addUser(), await addUser()];
    const fresh = await addNew(book, "ON_SALE", 1000);
    await pool.query("UPDATE products SET stock = 20 WHERE id = ?", [fresh]);
    for (let i = 0; i < 10; i++) {
      const [fromA, fromB] = [await addMemberBook(book, { seller_id: a.id }), await addMemberBook(book, { seller_id: b.id })];
      const orders = await Promise.all([orderAs(a, items(fresh, fromB)), orderAs(b, items(fromA, fresh))]);
      await Promise.all(orders.map((o, n) => payOrder([a, b][n]!.id, o.id, `mock-card-${o.orderNo}`)));
    }
    expect(await rows("SELECT COUNT(*) AS n FROM orders WHERE status = 'PAID'")).toEqual([{ n: 20 }]);
  }, 20_000);
});
