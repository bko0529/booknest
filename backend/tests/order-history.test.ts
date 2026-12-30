import bcrypt from "bcrypt";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.ts";
import { pool, withTransaction } from "../src/db.ts";
import { insertUser } from "../src/modules/users/users.repository.ts";
import { addBook, addMemberBook, addNew, insert, resetDb, sell } from "./book-fixtures.ts";

const password = "Test1234!";
const passwordHash = await bcrypt.hash(password, 4);
let me: number;
let addressId: number;
let cookie: string;
let book: number;

const get = (path: string) => request(app).get(path).set("Cookie", cookie);
const post = (path: string, body: object) => request(app).post(path).set("Cookie", cookie).send(body);

async function buy(items: { productId: number; quantity: number }[], changes: object = {}): Promise<number> {
  const { body } = await post("/api/orders", {
    items, addressId, recipient: "이수령", phone: "010-1234-5678", ...changes,
  });
  const paid = await post(`/api/orders/${body.id}/pay`, { paymentKey: `mock-card-${body.orderNo}` });
  expect(paid.body.status).toBe("PAID");
  return body.id;
}

beforeEach(async () => {
  await resetDb();
  me = await withTransaction((conn) =>
    insertUser(conn, {
      email: "history@example.com", passwordHash, name: "김회원", nickname: "구매자", phone: "01011112222",
      birthDate: "2000-01-02", role: "USER", pointBalance: 5000,
    }),
  );
  addressId = await insert("addresses", {
    user_id: me, recipient: "김수령", phone: "01012345678", zipcode: "00101", address: "달빛로 1", address_detail: "101호",
  });
  const res = await request(app).post("/api/auth/login").send({ email: "history@example.com", password });
  cookie = res.headers["set-cookie"]![0]!.split(";")[0]!;
  book = await addBook("달빛 서점");
});
afterAll(() => pool.end());

describe("주문 내역 조회 (FR-PO-01)", () => {
  it("결제한 내 주문만 최근 순서로 보여준다", async () => {
    const fresh = await addNew(book, "ON_SALE", 8000);
    const used = await addMemberBook(book);
    await sell(fresh, 1); // 다른 회원의 주문
    const first = await buy([{ productId: fresh, quantity: 2 }]);
    const second = await buy([{ productId: fresh, quantity: 1 }, { productId: used, quantity: 1 }]);
    await post("/api/orders", { items: [{ productId: fresh, quantity: 1 }], addressId, recipient: "수령", phone: "0212345678" });

    const { body } = await get("/api/orders");
    expect(body).toMatchObject({ total: 2, page: 1, pageSize: 20 });
    expect(body.orders.map((order: { id: number }) => order.id)).toEqual([second, first]);
    expect(body.orders[1]).toEqual({
      id: first, orderNo: expect.any(String), orderedAt: expect.any(String), payAmount: 18500,
      items: [
        {
          id: expect.any(Number), productId: fresh, bookId: book, title: "달빛 서점", coverUrl: null,
          type: "NEW", grade: null, price: 8000, quantity: 2, status: "READY",
        },
      ],
    });
    expect(Math.abs(Date.now() - Date.parse(body.orders[0].orderedAt))).toBeLessThan(10_000);
    expect(body.orders[0].items).toHaveLength(2);
  });

  it("한 페이지에 20개씩 나눈다", async () => {
    for (let i = 1; i <= 21; i++) {
      await insert("orders", {
        order_no: `H${i}`, user_id: me, status: "PAID", items_amount: 1000, pay_amount: 1000, recipient: "수령",
        recipient_phone: "01000000000", zipcode: "00000", address: "주소", expires_at: new Date(),
      });
    }
    const orderNos = async (page: string) =>
      (await get(`/api/orders?page=${page}`)).body.orders.map((order: { orderNo: string }) => order.orderNo);
    expect(await orderNos("1")).toHaveLength(20);
    expect(await orderNos("2")).toEqual(["H1"]);
    expect(await orderNos("3")).toEqual([]);
    expect((await get("/api/orders?page=abc")).body.page).toBe(1);
  });

  it("주문이 없으면 빈 목록을, 비회원에게는 401을 돌려준다", async () => {
    expect((await get("/api/orders")).body).toEqual({ orders: [], total: 0, page: 1, pageSize: 20 });
    cookie = "";
    expect((await get("/api/orders")).status).toBe(401);
    expect((await get("/api/orders/1")).status).toBe(401);
  });
});

describe("주문 상세 (FR-PO-01)", () => {
  it("보내는 사람별로 묶고, 금액과 배송지는 주문할 때의 값을 보여준다", async () => {
    const fresh = await addNew(book, "ON_SALE", 8000);
    const used = await addMemberBook(book, { price: 9000, shipping_fee: 3000 });
    const id = await buy([{ productId: used, quantity: 1 }, { productId: fresh, quantity: 2 }], {
      point: 2000, deliveryMessage: "문 앞",
    });
    await pool.query("UPDATE products SET price = 100 WHERE id = ?", [fresh]);
    await pool.query("DELETE FROM addresses");

    const { body } = await get(`/api/orders/${id}`);
    const { groups, ...info } = body;
    expect(info).toEqual({
      id, orderNo: expect.any(String), orderedAt: expect.any(String), itemsAmount: 25000, discountAmount: 0, shippingFee: 5500,
      pointUsed: 2000, payAmount: 28500, paymentMethod: "신용카드", recipient: "이수령", phone: "01012345678",
      zipcode: "00101", address: "달빛로 1 101호", deliveryMessage: "문 앞",
    });
    expect(groups).toMatchObject([
      { sellerId: null, sellerNickname: null, shippingFee: 2500, items: [{ productId: fresh, price: 8000, quantity: 2 }] },
      { sellerNickname: "독서왕", shippingFee: 3000, items: [{ productId: used, price: 9000, grade: "GOOD" }] },
    ]);
  });

  it("상품마다 배송 상태와 처리 상태를 보여주고, 탈퇴한 판매자의 닉네임은 숨긴다", async () => {
    const [a, b] = [await addMemberBook(book), await addMemberBook(book)];
    const id = await buy([{ productId: a, quantity: 1 }, { productId: b, quantity: 1 }]);
    await pool.query("UPDATE deliveries SET status = 'SHIPPING' WHERE order_id = ?", [id]);
    await pool.query("UPDATE order_items SET status = 'RETURN_REQUESTED' WHERE product_id = ?", [a]);
    await pool.query("UPDATE users SET status = 'WITHDRAWN' WHERE nickname = '독서왕'");
    const [group] = (await get(`/api/orders/${id}`)).body.groups;
    expect(group.sellerNickname).toBe("탈퇴한 회원");
    const status = (productId: number) =>
      group.items.find((item: { productId: number }) => item.productId === productId).status;
    expect([status(a), status(b)]).toEqual(["RETURN_REQUESTED", "SHIPPING"]);
  });

  it("없는 주문, 다른 회원의 주문, 결제하지 않은 주문은 404를 돌려준다", async () => {
    const fresh = await addNew(book);
    await sell(fresh, 1);
    const [[other]] = (await pool.query("SELECT id FROM orders")) as unknown as [[{ id: number }]];
    const pending = await post("/api/orders", {
      items: [{ productId: fresh, quantity: 1 }], addressId, recipient: "수령", phone: "0212345678",
    });
    for (const id of [999999, other.id, pending.body.id]) expect((await get(`/api/orders/${id}`)).status).toBe(404);
    expect((await get("/api/orders/abc")).status).toBe(400);
  });
});
