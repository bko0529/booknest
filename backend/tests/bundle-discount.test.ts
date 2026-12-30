import bcrypt from "bcrypt";
import type { RowDataPacket } from "mysql2";
import request from "supertest";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { allocate } from "../src/allocate.ts";
import { app } from "../src/app.ts";
import { pool, withTransaction } from "../src/db.ts";
import * as payment from "../src/external/payment.ts";
import { calculateBundleDiscount } from "../src/modules/bundle-discounts/bundle-discount.ts";
import { cancelUnshippedDeliveries } from "../src/modules/orders/order-unshipped.service.ts";
import { calculateCancelRefund, calculateFaultRefund } from "../src/modules/orders/refund.ts";
import { insertUser } from "../src/modules/users/users.repository.ts";
import { addBook, addMemberBook, addNew, insert, resetDb } from "./book-fixtures.ts";

vi.mock("../src/external/payment.ts", async (original) => {
  const real = await original<typeof payment>();
  return { ...real, refundPayment: vi.fn(real.refundPayment) };
});

const password = "Test1234!";
const passwordHash = await bcrypt.hash(password, 4);
const refund = vi.mocked(payment.refundPayment);
let me: number;
let cookie: string;
let seller: number;
let sellerCookie: string;
let other: number;
let addressId: number;
let book: number;
let phone = 10_000_000;

const rows = async (sql: string, values: unknown[] = []) => (await pool.query<RowDataPacket[]>(sql, values))[0];
const get = (path: string, who = cookie) => request(app).get(path).set("Cookie", who);
const post = (path: string, body: object = {}) => request(app).post(path).set("Cookie", cookie).send(body);
const setDiscount = (body: object, who = sellerCookie) =>
  request(app).put("/api/users/me/bundle-discount").set("Cookie", who).send(body);
const add = (price: number, changes: object = {}) =>
  addMemberBook(book, { seller_id: seller, price, shipping_fee: 2500, ...changes });
const preview = async (ids: number[]) =>
  (await get(`/api/order-previews?items=${ids.map((id) => `${id}:1`).join(",")}`)).body;
const items = (orderId: number) =>
  rows("SELECT id, status, discount_amount AS discount, point_used AS point FROM order_items WHERE order_id = ? ORDER BY id", [orderId]);
const delivery = async (orderId: number) =>
  (await rows("SELECT status, shipping_fee AS fee, discount_amount AS discount FROM deliveries WHERE order_id = ?", [orderId]))[0];
const balance = async () => (await rows("SELECT point_balance AS n FROM users WHERE id = ?", [me]))[0]!.n;

const order = (ids: number[], point = 0) =>
  post("/api/orders", {
    items: ids.map((productId) => ({ productId, quantity: 1 })), addressId, recipient: "이수령", phone: "0212345678", point,
  });

async function buy(ids: number[], point = 0): Promise<{ id: number; payAmount: number; items: number[] }> {
  const { body } = await order(ids, point);
  if (body.status !== "PAID") {
    const paid = await post(`/api/orders/${body.id}/pay`, { paymentKey: `mock-card-${body.orderNo}` });
    expect(paid.body.status).toBe("PAID");
  }
  return { id: body.id, payAmount: body.payAmount, items: (await items(body.id)).map((item) => item.id) };
}

const cancel = (itemId: number) => post(`/api/order-items/${itemId}/cancel`);

async function join(nickname: string): Promise<[number, string]> {
  const email = `user${++phone}@example.com`;
  const id = await withTransaction((conn) =>
    insertUser(conn, {
      email, passwordHash, name: "김회원", nickname, phone: `010${phone}`, birthDate: "2000-01-02", role: "USER", pointBalance: 0,
    }),
  );
  const res = await request(app).post("/api/auth/login").send({ email, password });
  return [id, res.headers["set-cookie"]![0]!.split(";")[0]!];
}

beforeEach(async () => {
  await resetDb();
  [seller, sellerCookie] = await join("책방주인");
  [other] = await join("다른주인");
  [me, cookie] = await join("구매왕");
  await pool.query("UPDATE users SET point_balance = 30000 WHERE id = ?", [me]);
  addressId = await insert("addresses", {
    user_id: me, recipient: "김수령", phone: "01012345678", zipcode: "00101", address: "달빛로 1", address_detail: "101호",
  });
  book = await addBook("달빛 서점");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.mocked(console.error).mockRestore();
  refund.mockClear();
});
afterAll(() => pool.end());

describe("묶음 할인 계산 (FR-MK-19)", () => {
  const book = (price: number) => ({ price, quantity: 1 });

  it("2권부터 할인하고, 할인을 정하지 않았으면 할인하지 않는다", () => {
    expect(calculateBundleDiscount(1000, [])).toBe(0);
    expect(calculateBundleDiscount(1000, [book(9000)])).toBe(0);
    expect(calculateBundleDiscount(1000, [book(9000), book(100)])).toBe(1000);
    expect(calculateBundleDiscount(null, [book(9000), book(100)])).toBe(0);
  });

  it("할인 금액이 상품 금액 이상이면 할인하지 않는다", () => {
    expect(calculateBundleDiscount(3000, [book(1500), book(1400)])).toBe(0);
    expect(calculateBundleDiscount(3000, [book(1500), book(1500)])).toBe(0);
    expect(calculateBundleDiscount(3000, [book(1500), book(1600)])).toBe(3000);
  });

  it("상품 금액의 비율로 나누고 1원 미만은 버린 뒤, 남은 금액은 가장 큰 상품에 더한다", () => {
    expect(allocate(1000, [6000, 7500])).toEqual([444, 556]);
  });
});

describe("할인 설정 (FR-MK-19)", () => {
  const saved = async () => (await get("/api/users/me/bundle-discount", sellerCookie)).body;

  it("500원부터 10,000원까지 100원 단위로 정하고 해제한다", async () => {
    expect(await saved()).toEqual({ amount: null });
    for (const amount of [500, 600, 9900, 10_000]) {
      expect((await setDiscount({ amount })).status).toBe(204);
      expect(await saved()).toEqual({ amount });
    }
    for (const amount of [0, 400, 499, 501, 550, 10_001, 10_100, -500, 500.5, "500", undefined]) {
      expect((await setDiscount({ amount })).body.code).toBe("INVALID_INPUT");
    }
    expect(await saved()).toEqual({ amount: 10_000 });
    expect((await setDiscount({ amount: null })).status).toBe(204);
    expect(await saved()).toEqual({ amount: null });
  });

  it("내 할인만 바꾸고, 비회원은 정할 수 없다", async () => {
    await setDiscount({ amount: 1000 });
    expect((await get("/api/users/me/bundle-discount")).body).toEqual({ amount: null });
    expect((await setDiscount({ amount: 1000 }, "")).status).toBe(401);
    expect((await get("/api/users/me/bundle-discount", "")).status).toBe(401);
  });

  it("판매자 페이지에서 누구나 할인 금액을 본다 (FR-SC-09)", async () => {
    await add(9000);
    const shown = async () => (await request(app).get(`/api/sellers/${seller}`)).body.bundleDiscount;
    expect(await shown()).toBeNull();
    await setDiscount({ amount: 1500 });
    expect(await shown()).toBe(1500);
  });
});

describe("장바구니와 구매 화면 (FR-OR-02, FR-OR-07)", () => {
  beforeEach(() => setDiscount({ amount: 1000 }));

  it("고른 상품이 2권 이상일 때만 할인하고, 조건은 늘 알려준다", async () => {
    const [a, b, c] = [await add(7500), await add(6000), await addMemberBook(book, { seller_id: other, price: 5000 })];
    const fresh = await addNew(book, "ON_SALE", 8000);
    for (const productId of [a, b, c, fresh]) await post("/api/cart-items", { productId });
    const cart = async (query = "") => (await get(`/api/cart-items${query}`)).body;
    const group = (body: { groups: { sellerId: number | null }[] }, id: number | null) =>
      body.groups.find((found) => found.sellerId === id);

    const all = await cart();
    expect(group(all, seller)).toMatchObject({ itemsAmount: 13500, bundleDiscount: 1000, discountAmount: 1000, shippingFee: 2500 });
    expect(group(all, other)).toMatchObject({ bundleDiscount: null, discountAmount: 0 });
    expect(group(all, null)).toMatchObject({ bundleDiscount: null, discountAmount: 0 });
    expect(all).toMatchObject({ itemsAmount: 26500, discountAmount: 1000, shippingFee: 8000, totalAmount: 33500 });

    const one = await cart(`?selected=${a},${c}`);
    expect(group(one, seller)).toMatchObject({ bundleDiscount: 1000, discountAmount: 0 });
    expect(one).toMatchObject({ itemsAmount: 12500, discountAmount: 0, totalAmount: 18000 });
  });

  it("할인을 뺀 금액을 결제하고, 할인을 뺀 상품 금액까지만 적립금을 쓴다", async () => {
    const ids = [await add(7500), await add(6000)];
    expect(await preview(ids)).toMatchObject({ itemsAmount: 13500, discountAmount: 1000, shippingFee: 2500, payAmount: 15000 });
    expect((await order(ids, 12600)).body.code).toBe("POINT_OVER_AMOUNT");
    const { id, payAmount } = await buy(ids, 12500);
    expect(payAmount).toBe(2500);
    expect(await items(id)).toMatchObject([{ discount: 556, point: 6944 }, { discount: 444, point: 5556 }]);
  });

  it("수락된 제안 가격으로 계산한다 (FR-MK-17)", async () => {
    const [a, b] = [await add(9000, { accepts_offers: true }), await add(6000)];
    await insert("price_offers", {
      product_id: a, buyer_id: me, price: 7500, status: "ACCEPTED", expires_at: new Date(Date.now() + 3_600_000),
    });
    expect(await preview([a, b])).toMatchObject({ itemsAmount: 13500, discountAmount: 1000, payAmount: 15000 });
  });
});

describe("주문과 정산 (FR-MK-19, FR-MK-07)", () => {
  it("주문할 때의 할인을 저장하고, 나중에 할인을 바꿔도 그대로이다", async () => {
    await setDiscount({ amount: 1000 });
    const { id, payAmount } = await buy([await add(7500), await add(6000), await addNew(book, "ON_SALE", 8000)]);
    expect(payAmount).toBe(25500);
    await setDiscount({ amount: null });
    expect((await rows("SELECT items_amount AS items, discount_amount AS discount FROM orders"))[0]).toEqual({ items: 21500, discount: 1000 });
    const { body } = await get(`/api/orders/${id}`);
    expect(body).toMatchObject({ itemsAmount: 21500, discountAmount: 1000, payAmount: 25500 });
    expect(body.groups).toMatchObject([{ sellerId: null, discountAmount: 0 }, { sellerId: seller, discountAmount: 1000 }]);
  });

  it("판매 회원에게는 할인을 뺀 금액에서 수수료를 빼고 정산한다", async () => {
    await setDiscount({ amount: 1000 });
    const { id, items: [first] } = await buy([await add(7500), await add(6000)]);
    await pool.query("UPDATE deliveries SET status = 'DELIVERED', delivered_at = NOW() WHERE order_id = ?", [id]);
    expect((await post(`/api/order-items/${first}/confirm`)).status).toBe(200);
    // 7,500 - 556 = 6,944원, 수수료 694원, 배송비 2,500원
    expect(await rows("SELECT fee, amount FROM settlements")).toEqual([{ fee: 694, amount: 8750 }]);
  });
});

describe("취소와 환불 (FR-MK-19, FR-PO-09)", () => {
  it("기술 정의서 예: 1권이 남으면 할인 없이 다시 계산해 5,000원을 환불한다", async () => {
    await setDiscount({ amount: 1000 });
    const { id, items: [first, second] } = await buy([await add(7500), await add(6000)]);
    const amounts = {
      itemsAmount: 6000, discountDeduction: 1000, shippingRefund: 0, shippingDeduction: 0, refundPoint: 0, refundAmount: 5000,
    };
    expect((await get(`/api/order-items/${second}/cancel-preview`)).body).toMatchObject(amounts);
    expect((await cancel(second!)).body).toEqual(amounts);
    expect(await delivery(id)).toEqual({ status: "READY", fee: 2500, discount: 0 });
    expect((await items(id))[0]).toMatchObject({ status: "ORDERED", discount: 0 });
    expect((await cancel(first!)).body).toMatchObject({ discountDeduction: 0, shippingRefund: 2500, refundAmount: 10000 });
  });

  it("2권이 남으면 할인을 유지하고 남은 상품에 다시 나눈다", async () => {
    await setDiscount({ amount: 1000 });
    const { id, items: [a] } = await buy([await add(5000), await add(7500), await add(6000)]);
    expect((await cancel(a!)).body).toMatchObject({ discountDeduction: 0, refundAmount: 5000 });
    expect(await delivery(id)).toMatchObject({ discount: 1000 });
    expect((await items(id)).slice(1).map((item) => item.discount)).toEqual([556, 444]);
  });

  it("2권이 남아도 할인 금액이 남은 상품 금액 이상이면 할인하지 않는다", async () => {
    const book = (price: number) => ({ price, quantity: 1, discount: 0, pointUsed: 0 });
    const refundWith = (remaining: number[]) =>
      calculateCancelRefund(book(9000), {
        sellerId: 7, remaining: remaining.map(book), shippingFee: 0, discount: 3000, refundable: 1e9,
      });
    expect(refundWith([1500, 1500])).toMatchObject({ discountDeduction: 3000, refundAmount: 6000, discount: 0 });
    expect(refundWith([1500, 1600])).toMatchObject({ discountDeduction: 0, refundAmount: 9000, discount: 3000 });
  });

  it("뺄 할인이 취소한 상품보다 커도 더 청구하지 않고, 모두 취소하면 낸 돈을 전부 돌려준다", async () => {
    await setDiscount({ amount: 3000 });
    const { id, payAmount, items: [cheap, rest] } = await buy([await add(1000), await add(5000)]);
    expect((await cancel(cheap!)).body).toMatchObject({ discountDeduction: 1000, refundAmount: 0, refundPoint: 0 });
    expect(refund).not.toHaveBeenCalled();
    expect(await delivery(id)).toMatchObject({ discount: 2000 });
    expect((await items(id))[1]).toMatchObject({ discount: 2000 });
    expect((await cancel(rest!)).body).toMatchObject({ discountDeduction: 2000, shippingRefund: 2500, refundAmount: payAmount });
  });

  it("적립금을 함께 써도 돌려준 금액의 합이 낸 금액과 같다", async () => {
    await setDiscount({ amount: 1000 });
    for (const point of [0, 1000, 12500]) {
      const { payAmount, items: ids } = await buy([await add(7500), await add(6000)], point);
      const refunds = [];
      for (const itemId of ids) refunds.push((await cancel(itemId)).body);
      expect(refunds.reduce((sum, one) => sum + one.refundAmount + one.refundPoint, 0)).toBe(payAmount + point);
      expect(refunds.reduce((sum, one) => sum + one.refundAmount, 0)).toBeLessThanOrEqual(payAmount);
    }
  });

  it("두 권을 동시에 취소해도 낸 돈만큼만 돌려준다", async () => {
    await setDiscount({ amount: 1000 });
    const { id, payAmount, items: ids } = await buy([await add(7500), await add(6000)]);
    for (const res of await Promise.all(ids.map(cancel))) expect(res.status).toBe(200);
    expect(Number((await rows("SELECT SUM(refund_amount) AS n FROM order_items"))[0]!.n)).toBe(payAmount);
    expect(await delivery(id)).toEqual({ status: "CANCELED", fee: 0, discount: 0 });
  });

  it("판매 회원이 발송하지 않으면 전액 환불한다 (FR-MK-05)", async () => {
    await setDiscount({ amount: 1000 });
    const { payAmount } = await buy([await add(7500), await add(6000), await add(5000)], 2000);
    await pool.query("UPDATE deliveries SET ship_deadline = NOW() - INTERVAL 1 DAY");
    await cancelUnshippedDeliveries();
    const [sum] = await rows("SELECT SUM(refund_amount) AS amount, SUM(refund_point) AS point FROM order_items");
    expect(Number(sum!.amount) + Number(sum!.point)).toBe(payAmount + 2000);
    expect(await balance()).toBe(30000 - 2000 + Number(sum!.point));
  });

  it("환불하지 못하면 할인을 원래대로 되돌린다 (FR-ES-08)", async () => {
    await setDiscount({ amount: 1000 });
    for (const prices of [[7500, 6000], [7500, 6000, 5000]]) {
      const { id, items: [first] } = await buy(await Promise.all(prices.map((price) => add(price))));
      const before = await items(id);
      refund.mockRejectedValueOnce(new Error("연결 실패"));
      expect((await cancel(first!)).status).toBe(500);
      expect(await items(id)).toEqual(before);
      expect(await delivery(id)).toMatchObject({ discount: 1000 });
    }
  });

  it("배송완료 뒤에는 할인을 다시 계산하지 않고, 나눈 할인만 빼고 환불한다", () => {
    const item = { price: 6000, quantity: 1, discount: 444, pointUsed: 1000 };
    const rest = { shippingFee: 2500, refundable: 1e9 };
    expect(calculateFaultRefund(item, { allReturned: false, ...rest })).toEqual({
      itemsAmount: 6000, discountDeduction: 444, shippingRefund: 0, shippingDeduction: 0, refundPoint: 1000, refundAmount: 4556,
      shippingFee: 2500,
    });
    expect(calculateFaultRefund(item, { allReturned: true, ...rest })).toMatchObject({ refundAmount: 7056, shippingFee: 0 });
  });
});
