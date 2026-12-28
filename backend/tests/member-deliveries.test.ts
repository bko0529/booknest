import bcrypt from "bcrypt";
import type { RowDataPacket } from "mysql2";
import request from "supertest";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.ts";
import { endOfBusinessDay } from "../src/business-days.ts";
import { pool, withTransaction } from "../src/db.ts";
import * as payment from "../src/external/payment.ts";
import { formatDate } from "../src/format-date.ts";
import { updateDeliveries } from "../src/modules/deliveries/deliveries.service.ts";
import { addWarning, endRestrictions } from "../src/modules/orders/order-unshipped.repository.ts";
import { cancelUnshippedDeliveries } from "../src/modules/orders/order-unshipped.service.ts";
import { insertUser } from "../src/modules/users/users.repository.ts";
import { addBook, addMemberBook, addNew, insert, resetDb } from "./book-fixtures.ts";

vi.mock("../src/external/payment.ts", async (original) => {
  const real = await original<typeof payment>();
  return { ...real, refundPayment: vi.fn(real.refundPayment) };
});

const password = "Test1234!";
const passwordHash = await bcrypt.hash(password, 4);
const refund = vi.mocked(payment.refundPayment);
let count = 0;
let trackingNo = 100000000000;
let buyer: number;
let buyerCookie: string;
let seller: number;
let sellerCookie: string;
let addressId: number;
let book: number;

const rows = async (sql: string, values: unknown[] = []) => (await pool.query<RowDataPacket[]>(sql, values))[0];
const one = async (sql: string, values: unknown[] = []): Promise<RowDataPacket> => (await rows(sql, values))[0]!;
const get = (path: string, who: string) => request(app).get(path).set("Cookie", who);
const post = (path: string, who: string, body: object = {}) => request(app).post(path).set("Cookie", who).send(body);
const list = (who = sellerCookie) => get("/api/deliveries", who);
const notices = (userId: number) =>
  rows("SELECT type, title, content, link_path AS linkPath FROM notifications WHERE user_id = ? ORDER BY id", [userId]);
const userOf = (id: number) =>
  one("SELECT unshipped_warnings AS warnings, sell_restricted_until AS until, point_balance AS points FROM users WHERE id = ?", [id]);
const deliveryOf = (orderId: number, sellerId: number | null = seller) =>
  one("SELECT * FROM deliveries WHERE order_id = ? AND seller_id <=> ?", [orderId, sellerId]);
const itemsOf = (orderId: number) => rows("SELECT * FROM order_items WHERE order_id = ? ORDER BY id", [orderId]);
const productStatus = async (id: number) => (await one("SELECT status FROM products WHERE id = ?", [id])).status;
// 발송 기한까지 남은 시간(초). 음수이면 지났다.
const setDeadline = (orderId: number, seconds: number) =>
  pool.query("UPDATE deliveries SET ship_deadline = NOW() + INTERVAL ? SECOND WHERE order_id = ? AND seller_id IS NOT NULL", [
    seconds, orderId,
  ]);

async function addMember(): Promise<[number, string]> {
  const n = ++count;
  const email = `trade${n}@example.com`;
  const id = await withTransaction((conn) =>
    insertUser(conn, {
      email, passwordHash, name: "김회원", nickname: `거래${n}`, phone: `0107${String(n).padStart(7, "0")}`,
      birthDate: "2000-01-02", role: "USER", pointBalance: 30000,
    }),
  );
  const res = await request(app).post("/api/auth/login").send({ email, password });
  return [id, res.headers["set-cookie"]![0]!.split(";")[0]!];
}

const mine = (price = 9000, sellerId = seller) => addMemberBook(book, { seller_id: sellerId, price });

async function order(productIds: number[], { point = 0, pay = true } = {}): Promise<number> {
  const items = productIds.map((productId) => ({ productId, quantity: 1 }));
  const { body } = await post("/api/orders", buyerCookie, { items, addressId, recipient: "이수령", phone: "0212345678", point });
  if (pay && body.status !== "PAID") {
    const paid = await post(`/api/orders/${body.id}/pay`, buyerCookie, { paymentKey: `mock-card-${body.orderNo}` });
    expect(paid.body.status).toBe("PAID");
  }
  return body.id;
}

async function ship(orderId: number, who = sellerCookie, body: object = {}) {
  const { id } = await deliveryOf(orderId);
  const itemIds = (await rows("SELECT id FROM order_items WHERE delivery_id = ?", [id])).map((row) => row.id);
  return post(`/api/deliveries/${id}/ship`, who, {
    carrier: "한진택배", trackingNo: String(++trackingNo), itemIds, ...body,
  });
}

beforeEach(async () => {
  await resetDb();
  [buyer, buyerCookie] = await addMember();
  [seller, sellerCookie] = await addMember();
  addressId = await insert("addresses", {
    user_id: buyer, recipient: "김수령", phone: "01012345678", zipcode: "00101", address: "달빛로 1", address_detail: "101호",
  });
  book = await addBook("달빛 서점");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.mocked(console.error).mockRestore();
  refund.mockClear();
});
afterAll(() => pool.end());

describe("판매 주문 확인 (FR-MK-03)", () => {
  it("결제완료되면 판매 회원에게 알리고, 보낼 상품과 배송지, 발송 기한을 보여준다", async () => {
    const productId = await mine();
    const orderId = await order([productId, await addNew(book)], { pay: false });
    expect(await notices(seller)).toEqual([]);
    expect((await list()).body.total).toBe(0);

    const { order_no: orderNo } = await one("SELECT order_no FROM orders WHERE id = ?", [orderId]);
    await post(`/api/orders/${orderId}/pay`, buyerCookie, { paymentKey: `mock-card-${orderNo}` });
    const deadline = endOfBusinessDay(new Date(), 3);
    const date = formatDate(deadline);
    expect(await notices(seller)).toEqual([
      {
        type: "TRADE", title: "상품 판매", linkPath: "/my-shop/orders",
        content: `주문번호 ${orderNo}의 상품이 판매되었습니다. ${date}까지 발송해 주세요.`,
      },
    ]);
    const { body } = await list();
    expect(body).toEqual({
      total: 1, page: 1, pageSize: 20,
      deliveries: [
        {
          id: (await deliveryOf(orderId)).id, status: "READY", orderNo, orderedAt: expect.any(String),
          recipient: "이수령", phone: "0212345678", zipcode: "00101", address: "달빛로 1 101호", deliveryMessage: null,
          shipDeadline: deadline.toISOString(),
          items: [{ id: expect.any(Number), title: "달빛 서점", type: "MEMBER", grade: "GOOD", quantity: 1 }],
        },
      ],
    });
    expect((await deliveryOf(orderId, null)).ship_deadline).toBeNull();
  });

  it("적립금만으로 결제해도 알리고, 같은 결제를 다시 요청해도 한 번만 알린다", async () => {
    const free = await addMemberBook(book, { seller_id: seller, shipping_fee: 0 });
    const paidByPoint = await order([free], { point: 9000 });
    expect((await one("SELECT status FROM orders WHERE id = ?", [paidByPoint])).status).toBe("PAID");
    expect(await notices(seller)).toHaveLength(1);

    const orderId = await order([await mine()]);
    const { order_no: orderNo } = await one("SELECT order_no FROM orders WHERE id = ?", [orderId]);
    await post(`/api/orders/${orderId}/pay`, buyerCookie, { paymentKey: `mock-card-${orderNo}` });
    expect(await notices(seller)).toHaveLength(2);
  });

  it("판매자마다 자기 상품만 보고, 기한이 먼저인 것부터 보여준다", async () => {
    const [other, otherCookie] = await addMember();
    const first = await order([await mine(), await mine(8000, other)]);
    const second = await order([await mine()]);
    await setDeadline(second, 60);
    const ids = (await list()).body.deliveries.map((delivery: { id: number }) => delivery.id);
    expect(ids).toEqual([(await deliveryOf(second)).id, (await deliveryOf(first)).id]);
    expect((await list(otherCookie)).body.deliveries).toMatchObject([{ id: (await deliveryOf(first, other)).id }]);
    expect((await list(buyerCookie)).body.total).toBe(0);
    expect((await request(app).get("/api/deliveries")).status).toBe(401);
  });
});

describe("발송 처리 (FR-MK-04)", () => {
  it("송장번호를 저장하고 배송중으로 바꾸며, 구매 회원에게 알린다", async () => {
    const productId = await mine();
    const orderId = await order([productId]);
    expect((await ship(orderId, sellerCookie, { trackingNo: "1234-5678-9012" })).status).toBe(204);

    expect(await deliveryOf(orderId)).toMatchObject({
      status: "SHIPPING", carrier: "한진택배", tracking_no: "123456789012", shipped_at: expect.any(Date),
    });
    expect((await list()).body.total).toBe(0);
    expect((await get("/api/member-products", sellerCookie)).body.products).toMatchObject([{ status: "SHIPPING" }]);
    expect((await get(`/api/orders/${orderId}`, buyerCookie)).text).toContain("SHIPPING");
    expect(await notices(buyer)).toMatchObject([
      { type: "DELIVERY", content: expect.stringContaining("한진택배 123456789012"), linkPath: `/my-page/orders/${orderId}` },
    ]);
    expect((await ship(orderId)).body.code).toBe("NOT_SHIPPABLE");
  });

  it("배송사에서 조회한 배송완료를 구매 회원과 판매 회원의 화면에 반영한다", async () => {
    const orderId = await order([await mine()]);
    await ship(orderId);
    await updateDeliveries();
    await updateDeliveries();
    expect((await deliveryOf(orderId)).status).toBe("DELIVERED");
    expect((await get("/api/member-products", sellerCookie)).body.products).toMatchObject([{ status: "DELIVERED" }]);
  });

  it("발송 기한 안에만 보낼 수 있다", async () => {
    const inTime = await order([await mine()]);
    await setDeadline(inTime, 30);
    expect((await ship(inTime)).status).toBe(204);

    const late = await order([await mine()]);
    await setDeadline(late, -1);
    expect((await list()).body.total).toBe(0);
    const res = await ship(late);
    expect([res.status, res.body.code]).toEqual([409, "NOT_SHIPPABLE"]);
    expect((await deliveryOf(late)).status).toBe("READY");
  });

  it("다른 회원의 주문, 북네스트의 주문, 결제 전 주문은 보낼 수 없다", async () => {
    const orderId = await order([await mine(), await addNew(book)]);
    expect((await ship(orderId, buyerCookie)).status).toBe(404);
    const ours = await deliveryOf(orderId, null);
    const body = { carrier: "한진택배", trackingNo: "1234567890", itemIds: [1] };
    expect((await post(`/api/deliveries/${ours.id}/ship`, sellerCookie, body)).status).toBe(404);
    expect((await ship(await order([await mine()], { pay: false }))).status).toBe(404);
    expect((await request(app).post(`/api/deliveries/${ours.id}/ship`).send(body)).status).toBe(401);
  });

  it("택배사와 송장번호를 확인하고, 그사이 취소된 상품이 있으면 보내지 않는다", async () => {
    const orderId = await order([await mine(), await mine()]);
    expect((await ship(orderId, sellerCookie, { carrier: "모르는 택배" })).status).toBe(400);
    expect((await ship(orderId, sellerCookie, { trackingNo: "123" })).status).toBe(400);
    const [first] = await itemsOf(orderId);
    await post(`/api/order-items/${first!.id}/cancel`, buyerCookie);
    expect((await ship(orderId)).body.code).toBe("ITEMS_CHANGED");
    expect((await deliveryOf(orderId)).status).toBe("READY");
  });
});

describe("미발송 자동 취소 (FR-MK-05)", () => {
  it("기한이 지나면 상품 금액과 배송비, 적립금을 모두 돌려주고 경고를 한 번만 더한다", async () => {
    const products = [await mine(9000), await mine(7000)];
    const orderId = await order(products, { point: 1000 });
    const { pay_amount: payAmount, order_no: orderNo } = await one("SELECT * FROM orders WHERE id = ?", [orderId]);
    expect(payAmount).toBe(18000); // 9,000 + 7,000 + 배송비 3,000 - 적립금 1,000
    await setDeadline(orderId, 30);
    await cancelUnshippedDeliveries();
    expect((await deliveryOf(orderId)).status).toBe("READY");

    await setDeadline(orderId, -1);
    await cancelUnshippedDeliveries();
    await cancelUnshippedDeliveries();
    expect(refund.mock.calls.reduce((sum, [{ amount }]) => sum + amount, 0)).toBe(18000);
    expect(await deliveryOf(orderId)).toMatchObject({ status: "CANCELED", shipping_fee: 0 });
    expect((await itemsOf(orderId)).map((item) => item.status)).toEqual(["CANCELED", "CANCELED"]);
    expect((await userOf(buyer)).points).toBe(30000);
    expect(await userOf(seller)).toMatchObject({ warnings: 1, until: null });

    // 다시 팔지 않고 거래 취소로 보여준다.
    expect(await Promise.all(products.map(productStatus))).toEqual(["SOLD", "SOLD"]);
    const { body } = await get("/api/member-products", sellerCookie);
    expect(body.products.map((product: { status: string }) => product.status)).toEqual(["CANCELED", "CANCELED"]);

    expect(await notices(buyer)).toEqual([
      {
        type: "ORDER", title: "미발송 주문 취소", linkPath: `/my-page/orders/${orderId}`,
        content: `주문번호 ${orderNo}의 회원 중고 상품이 기한 안에 발송되지 않아 취소했습니다. 결제한 금액을 모두 환불했습니다.`,
      },
    ]);
    const [, canceled, ...rest] = await notices(seller);
    expect(canceled).toMatchObject({ type: "TRADE", content: expect.stringContaining("미발송 경고 1회.") });
    expect(rest).toEqual([]);
  });

  it("같은 주문의 다른 배송과 이미 보낸 상품은 그대로 둔다", async () => {
    const mixed = await order([await mine(), await addNew(book)]);
    const shipped = await order([await mine()]);
    await ship(shipped);
    await setDeadline(mixed, -1);
    await setDeadline(shipped, -1);
    await cancelUnshippedDeliveries();
    expect((await deliveryOf(mixed)).status).toBe("CANCELED");
    expect((await deliveryOf(mixed, null)).status).toBe("READY");
    expect((await deliveryOf(shipped)).status).toBe("SHIPPING");
    expect((await userOf(seller)).warnings).toBe(1);
  });

  it("환불에 실패하면 되돌리고 다음 시각에 다시 하며, 다른 주문은 계속 처리한다", async () => {
    const failed = await order([await mine()]);
    const other = await order([await mine()]);
    await setDeadline(failed, -1);
    await setDeadline(other, -1);
    refund.mockRejectedValueOnce(new Error("연결 실패"));
    await cancelUnshippedDeliveries();
    expect((await deliveryOf(failed)).status).toBe("READY");
    expect((await deliveryOf(other)).status).toBe("CANCELED");
    expect((await userOf(seller)).warnings).toBe(1);

    await cancelUnshippedDeliveries();
    expect((await deliveryOf(failed)).status).toBe("CANCELED");
    expect((await userOf(seller)).warnings).toBe(2);
  });

  it("구매 회원이 먼저 취소했으면 경고하지 않고 상품을 다시 판다", async () => {
    const productId = await mine();
    const orderId = await order([productId]);
    const [item] = await itemsOf(orderId);
    await post(`/api/order-items/${item!.id}/cancel`, buyerCookie);
    await setDeadline(orderId, -1);
    await cancelUnshippedDeliveries();
    expect((await userOf(seller)).warnings).toBe(0);
    expect(await productStatus(productId)).toBe("ON_SALE");
  });
});

describe("판매 제한 (FR-MK-06)", () => {
  const warn = () => withTransaction((conn) => addWarning(conn, seller));
  const setUser = (warnings: number, seconds: number | null) =>
    pool.query("UPDATE users SET unshipped_warnings = ?, sell_restricted_until = NOW() + INTERVAL ? SECOND WHERE id = ?", [
      warnings, seconds, seller,
    ]);
  const daysLeft = (until: Date | null) => Math.round((until!.getTime() - Date.now()) / (24 * 60 * 60 * 1000));

  it("경고가 2회이면 제한하지 않고 3회가 되면 30일 동안 제한하고 알린다", async () => {
    expect(await warn()).toEqual({ warnings: 1, restrictedUntil: null });
    expect(await warn()).toEqual({ warnings: 2, restrictedUntil: null });
    const orderId = await order([await mine()]);
    await setDeadline(orderId, -1);
    await cancelUnshippedDeliveries();
    const { warnings, until } = await userOf(seller);
    expect([warnings, daysLeft(until)]).toEqual([3, 30]);
    const date = formatDate(until);
    expect((await notices(seller)).at(-1)!.content).toContain(`미발송 경고 3회. ${date}까지 새로 판매 등록할 수 없습니다.`);
    expect((await get("/api/member-products/seller-status", sellerCookie)).body.restrictedUntil).toBe(until.toISOString());
  });

  it("제한 중에 경고가 더 쌓여도 기간을 늘리지 않는다", async () => {
    await setUser(3, 24 * 60 * 60);
    const { warnings, restrictedUntil } = await warn();
    expect([warnings, daysLeft(restrictedUntil)]).toEqual([4, 1]);
  });

  it("제한이 끝났으면 초기화하기 전이어도 경고를 1회부터 센다", async () => {
    await setUser(3, -1);
    expect(await warn()).toEqual({ warnings: 1, restrictedUntil: null });
  });

  it("제한 기간이 끝난 회원만 경고를 초기화하고 제한을 푼다", async () => {
    await setUser(3, 60);
    await endRestrictions();
    expect((await userOf(seller)).warnings).toBe(3);
    await setUser(3, 0);
    await endRestrictions();
    expect(await userOf(seller)).toMatchObject({ warnings: 0, until: null });
    await setUser(2, null);
    await endRestrictions();
    expect((await userOf(seller)).warnings).toBe(2);
  });

  it("제한 중에도 이미 판매 중인 상품은 살 수 있다", async () => {
    const productId = await mine();
    await setUser(3, 60);
    await order([productId]);
    expect(await productStatus(productId)).toBe("SOLD");
  });
});
