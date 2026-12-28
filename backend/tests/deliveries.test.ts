import bcrypt from "bcrypt";
import type { RowDataPacket } from "mysql2";
import request from "supertest";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.ts";
import { pool, withTransaction } from "../src/db.ts";
import { updateDeliveries } from "../src/modules/deliveries/deliveries.service.ts";
import { insertUser } from "../src/modules/users/users.repository.ts";
import { addBook, addBuybackBook, addMemberBook, addNew, insert, resetDb } from "./book-fixtures.ts";

const password = "Test1234!";
const passwordHash = await bcrypt.hash(password, 4);
let count = 0;
let buyer: number;
let buyerCookie: string;
let admin: string;
let book: number;

async function addMember(role: "USER" | "ADMIN") {
  const n = ++count;
  const email = `delivery${n}@example.com`;
  const id = await withTransaction((conn) =>
    insertUser(conn, {
      email, passwordHash, name: "김회원", nickname: `배송${n}`, phone: `0106${String(n).padStart(7, "0")}`,
      birthDate: "2000-01-02", role, pointBalance: 0,
    }),
  );
  const res = await request(app).post("/api/auth/login").send({ email, password });
  return { id, cookie: res.headers["set-cookie"]![0]!.split(";")[0]! };
}

// 보내는 사람 한 명의 배송 하나가 든 주문을 만든다.
async function addDelivery(
  productIds: number[],
  { delivery = {}, order = {}, item = {} }: { delivery?: object; order?: object; item?: object } = {},
): Promise<{ id: number; orderId: number }> {
  const orderId = await insert("orders", {
    order_no: `D${++count}`, user_id: buyer, status: "PAID", items_amount: 1000, pay_amount: 1000, recipient: "이수령",
    recipient_phone: "01012345678", zipcode: "00101", address: "달빛로 1", delivery_message: "문 앞",
    expires_at: new Date(), ...order,
  });
  const id = await insert("deliveries", { order_id: orderId, ...delivery });
  for (const productId of productIds) {
    await insert("order_items", {
      order_id: orderId, delivery_id: id, product_id: productId, quantity: 2, unit_price: 500, ...item,
    });
  }
  return { id, orderId };
}
async function find(id: number): Promise<RowDataPacket> {
  const [rows] = await pool.query<RowDataPacket[]>("SELECT * FROM deliveries WHERE id = ?", [id]);
  return rows[0]!;
}

const list = (page = "1") => request(app).get(`/api/admin/deliveries?page=${page}`).set("Cookie", admin);
const prepare = (id: number | string) => request(app).post(`/api/admin/deliveries/${id}/prepare`).set("Cookie", admin);
// 화면에 보이는 상품을 모두 보낸다.
const itemIds = async (id: number) =>
  (await pool.query<RowDataPacket[]>("SELECT id FROM order_items WHERE delivery_id = ? AND status = 'ORDERED'", [id]))[0]
    .map((row) => row.id as number);
const ship = async (id: number, body: object = { carrier: "CJ대한통운", trackingNo: "123456789012" }) => {
  const ids = await itemIds(id);
  return request(app).post(`/api/admin/deliveries/${id}/ship`).set("Cookie", admin)
    .send({ itemIds: ids.length > 0 ? ids : [1], ...body });
};

beforeEach(async () => {
  await resetDb();
  ({ id: buyer, cookie: buyerCookie } = await addMember("USER"));
  ({ cookie: admin } = await addMember("ADMIN"));
  book = await addBook("달빛 서점");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});
afterAll(() => pool.end());

describe("발송할 주문 목록 (FR-MF-09)", () => {
  it("결제완료와 상품준비 상태의 북네스트 주문만 먼저 주문한 순서로 보여준다", async () => {
    const fresh = await addNew(book);
    const used = await addBuybackBook(book);
    const first = await addDelivery([fresh, used]);
    const second = await addDelivery([fresh], { delivery: { status: "PREPARING" } });
    for (const status of ["SHIPPED", "SHIPPING", "DELIVERED", "CANCELED"]) await addDelivery([fresh], { delivery: { status } });
    await addDelivery([fresh], { order: { status: "PENDING" } });
    await addDelivery([await addMemberBook(book)], { delivery: { seller_id: buyer } });

    const { body } = await list();
    expect(body).toMatchObject({ total: 2, page: 1, pageSize: 20 });
    expect(body.deliveries.map((delivery: { id: number }) => delivery.id)).toEqual([first.id, second.id]);
    expect(body.deliveries[0]).toEqual({
      id: first.id, status: "READY", orderNo: expect.any(String), orderedAt: expect.any(String), recipient: "이수령",
      phone: "01012345678", zipcode: "00101", address: "달빛로 1", deliveryMessage: "문 앞",
      shipDeadline: null,
      items: [
        { id: expect.any(Number), title: "달빛 서점", type: "NEW", grade: null, quantity: 2 },
        { id: expect.any(Number), title: "달빛 서점", type: "BUYBACK", grade: "GOOD", quantity: 2 },
      ],
    });
  });

  it("취소한 상품은 보낼 상품에서 뺀다", async () => {
    const { id, orderId } = await addDelivery([await addNew(book)]);
    await insert("order_items", {
      order_id: orderId, delivery_id: id, product_id: await addBuybackBook(book), unit_price: 500, status: "CANCELED",
    });
    const { items } = (await list()).body.deliveries[0];
    expect(items.map((item: { type: string }) => item.type)).toEqual(["NEW"]);
  });

  it("한 페이지에 20개씩 나눈다", async () => {
    const fresh = await addNew(book);
    for (let i = 0; i < 21; i++) await addDelivery([fresh]);
    expect((await list("1")).body.deliveries).toHaveLength(20);
    expect((await list("2")).body.deliveries).toHaveLength(1);
  });

  it("관리자만 쓸 수 있다", async () => {
    const { id } = await addDelivery([await addNew(book)]);
    const send = (cookie: string) => [
      request(app).get("/api/admin/deliveries").set("Cookie", cookie),
      request(app).post(`/api/admin/deliveries/${id}/prepare`).set("Cookie", cookie),
      request(app).post(`/api/admin/deliveries/${id}/ship`).set("Cookie", cookie),
    ];
    for (const res of await Promise.all(send(buyerCookie))) expect(res.status).toBe(403);
    for (const res of await Promise.all(send(""))) expect(res.status).toBe(401);
    expect((await find(id)).status).toBe("READY");
  });
});

describe("상품 준비와 발송 처리 (FR-MF-09)", () => {
  it("상품 준비를 시작하면 상품준비로 바꾸고, 다시 시작할 수 없다", async () => {
    const { id } = await addDelivery([await addNew(book)]);
    expect((await prepare(id)).status).toBe(204);
    expect((await find(id)).status).toBe("PREPARING");
    const again = await prepare(id);
    expect([again.status, again.body.code]).toEqual([409, "NOT_READY"]);
  });

  it("발송하면 송장을 저장하고, 주문 상세에 보여주고, 구매 회원에게 알린다", async () => {
    const { id, orderId } = await addDelivery([await addNew(book)], { delivery: { status: "PREPARING" } });
    expect((await ship(id, { carrier: "한진택배", trackingNo: " 1234-5678-9012 " })).status).toBe(204);
    expect(await find(id)).toMatchObject({
      status: "SHIPPED", carrier: "한진택배", tracking_no: "123456789012", shipped_at: expect.any(Date), delivered_at: null,
    });
    const detail = await request(app).get(`/api/orders/${orderId}`).set("Cookie", buyerCookie);
    expect(detail.body.groups).toMatchObject([
      { carrier: "한진택배", trackingNo: "123456789012", items: [{ status: "SHIPPED" }] },
    ]);
    const inbox = await request(app).get("/api/notifications").set("Cookie", buyerCookie);
    expect(inbox.body.notifications).toMatchObject([
      { type: "DELIVERY", title: "상품 발송", linkPath: `/my-page/orders/${orderId}` },
    ]);
    expect(inbox.body.notifications[0].content).toContain("한진택배 123456789012");
  });

  it("결제완료 상태에서도 바로 발송할 수 있고, 동시에 눌러도 한 번만 발송한다", async () => {
    const { id } = await addDelivery([await addNew(book)]);
    const results = await Promise.all([
      ship(id, { carrier: "CJ대한통운", trackingNo: "1111111111" }),
      ship(id, { carrier: "CJ대한통운", trackingNo: "2222222222" }),
    ]);
    expect(results.map((res) => res.status).sort()).toEqual([204, 409]);
    const [rows] = await pool.query<RowDataPacket[]>("SELECT id FROM notifications WHERE user_id = ?", [buyer]);
    expect(rows).toHaveLength(1);
  });

  it("취소했거나 이미 보낸 주문은 409, 없거나 회원이 보내거나 결제하지 않은 주문은 404이다", async () => {
    const fresh = await addNew(book);
    for (const status of ["SHIPPED", "SHIPPING", "DELIVERED", "CANCELED"]) {
      const { id } = await addDelivery([fresh], { delivery: { status } });
      expect((await ship(id)).body.code).toBe("NOT_SHIPPABLE");
      expect((await prepare(id)).status).toBe(409);
      expect((await find(id)).status).toBe(status);
    }
    const member = await addDelivery([await addMemberBook(book)], { delivery: { seller_id: buyer } });
    const pending = await addDelivery([fresh], { order: { status: "PENDING" } });
    for (const id of [member.id, pending.id, 999999]) {
      expect((await ship(id)).status).toBe(404);
      expect((await prepare(id)).status).toBe(404);
    }
    expect((await prepare("abc")).status).toBe(400);
  });

  it("택배사와 송장번호를 확인한다", async () => {
    const { id } = await addDelivery([await addNew(book)]);
    const carrier = "CJ대한통운";
    for (const body of [
      {}, { carrier }, { trackingNo: "1234567890" }, { carrier: "없는택배", trackingNo: "1234567890" },
      { carrier, trackingNo: "123456789" }, { carrier, trackingNo: "123456789012345" },
      { carrier, trackingNo: "12345678AB" }, { carrier, trackingNo: 1234567890 },
    ]) expect((await ship(id, body)).status).toBe(400);
    expect((await find(id)).status).toBe("READY");
    expect((await ship(id, { carrier, trackingNo: "1234567890" })).status).toBe(204);
    const other = await addDelivery([await addBuybackBook(book)]);
    expect((await ship(other.id, { carrier, trackingNo: "12345678901234" })).status).toBe(204);
  });

  it("화면에서 본 상품과 지금 보낼 상품이 다르면 발송하지 않는다", async () => {
    const { id } = await addDelivery([await addNew(book), await addBuybackBook(book)]);
    const seen = await itemIds(id);
    await pool.query("UPDATE order_items SET status = 'CANCELED' WHERE id = ?", [seen[0]]);
    const tracking = { carrier: "CJ대한통운", trackingNo: "1234567890" };
    for (const ids of [seen, [seen[0]], [seen[1], 999999]]) {
      const res = await ship(id, { ...tracking, itemIds: ids });
      expect([res.status, res.body.code]).toEqual([409, "ITEMS_CHANGED"]);
    }
    expect((await ship(id, { ...tracking, itemIds: [] })).status).toBe(400);
    expect(await find(id)).toMatchObject({ status: "READY", tracking_no: null });
    expect((await ship(id, { ...tracking, itemIds: [seen[1]] })).status).toBe(204);
  });

  it("고를 수 있는 택배사를 알려준다", async () => {
    expect((await request(app).get("/api/carriers")).body.carriers).toContain("우체국택배");
  });
});

describe("배송 상태 조회 (FR-PO-02, FR-ES-05)", () => {
  it("보낸 상품을 배송중, 배송완료 순서로 바꾼다", async () => {
    const fresh = await addNew(book);
    const sent = await addDelivery([fresh], { delivery: { status: "SHIPPED", carrier: "로젠택배", tracking_no: "30000000001" } });
    const ready = await addDelivery([fresh]);
    await updateDeliveries();
    expect(await find(sent.id)).toMatchObject({ status: "SHIPPING", delivered_at: null });
    await updateDeliveries();
    const { status, delivered_at: deliveredAt } = await find(sent.id);
    expect(status).toBe("DELIVERED");
    // 이미 도착한 배송은 다시 조회하지 않아 배송완료 시각이 바뀌지 않는다.
    await pool.query("UPDATE deliveries SET delivered_at = '2026-01-02 03:04:05' WHERE id = ?", [sent.id]);
    const before = (await find(sent.id)).delivered_at;
    await updateDeliveries();
    expect((await find(sent.id)).delivered_at).toEqual(before);
    expect(deliveredAt).toBeInstanceOf(Date);
    expect((await find(ready.id)).status).toBe("READY");
  });

  it("한 건을 조회하지 못해도 상태를 그대로 두고 나머지를 조회한다", async () => {
    const fresh = await addNew(book);
    const sent = (trackingNo: string) =>
      addDelivery([fresh], { delivery: { status: "SHIPPED", carrier: "로젠택배", tracking_no: trackingNo } });
    const failing = await sent("30000010000");
    const working = await sent("30000000002");
    await updateDeliveries();
    expect((await find(failing.id)).status).toBe("SHIPPED");
    expect((await find(working.id)).status).toBe("SHIPPING");
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining("배송 조회 호출 실패"), expect.any(Error));
  });
});
