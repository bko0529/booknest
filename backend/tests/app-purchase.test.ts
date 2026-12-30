import bcrypt from "bcrypt";
import request from "supertest";
import { afterAll, beforeEach, expect, it } from "vitest";
import { app } from "../src/app.ts";
import { pool, withTransaction } from "../src/db.ts";
import { insertUser } from "../src/modules/users/users.repository.ts";
import { addBook, addMemberBook, addNew, insert, resetDb } from "./book-fixtures.ts";

// 앱 화면이 부르는 순서대로, 쿠키 없이 앱 토큰만으로 구매한다. 자세한 규칙은 기능마다 있는 테스트에서 확인한다.
const password = "Test1234!";
const passwordHash = await bcrypt.hash(password, 4);
let token: string;

const send = (method: "get" | "post" | "patch" | "delete", path: string, body?: object) =>
  request(app)[method](path).set("Authorization", `Bearer ${token}`).send(body);

beforeEach(async () => {
  await resetDb();
  await withTransaction((conn) =>
    insertUser(conn, {
      email: "app@example.com", passwordHash, name: "김회원", nickname: "앱회원", phone: "01099990000",
      birthDate: "2000-01-02", role: "USER", pointBalance: 0,
    }),
  );
  const res = await request(app).post("/api/auth/login").send({ email: "app@example.com", password, client: "APP" });
  token = res.body.token;
});
afterAll(() => pool.end());

it("앱 토큰으로 장바구니, 배송지, 구매, 주문 내역, 구매 취소, 알림함을 쓴다", async () => {
  const fresh = await addNew(await addBook("달빛 서점"), "ON_SALE", 8000);
  const member = await addMemberBook(await addBook("별빛 도서관"));
  const removed = await addMemberBook(await addBook("새벽 산책"));

  for (const productId of [fresh, member, removed]) {
    expect((await send("post", "/api/cart-items", { productId, quantity: 1 })).status).toBe(204);
  }
  expect((await send("patch", `/api/cart-items/${fresh}`, { quantity: 2 })).status).toBe(204);
  expect((await send("delete", `/api/cart-items/${removed}`)).status).toBe(204);
  const cart = await send("get", `/api/cart-items?selected=${fresh},${member}`);
  expect(cart.body).toMatchObject({ itemsAmount: 25000, shippingFee: 5500, totalAmount: 30500 });

  const recipient = { recipient: "김수령", phone: "010-1234-5678" };
  const place = { ...recipient, zipcode: "00101", address: "달빛로 1", addressDetail: "101호", isDefault: true };
  const { id: addressId } = (await send("post", "/api/addresses", place)).body;
  expect((await send("get", "/api/addresses")).body.addresses).toHaveLength(1);
  const preview = await send("get", `/api/order-previews?items=${fresh}:2,${member}:1&point=0`);
  expect(preview.body.payAmount).toBe(30500);

  const items = [{ productId: fresh, quantity: 2 }, { productId: member, quantity: 1 }];
  const order = (await send("post", "/api/orders", { ...recipient, addressId, items, point: 0 })).body;
  const paid = await send("post", `/api/orders/${order.id}/pay`, { paymentKey: `mock-card-${order.orderNo}` });
  expect(paid.body.status).toBe("PAID");
  expect((await send("get", "/api/cart-items")).body.groups).toEqual([]);

  expect((await send("get", "/api/orders")).body.orders).toMatchObject([{ id: order.id, payAmount: 30500 }]);
  const detail = (await send("get", `/api/orders/${order.id}`)).body;
  const bought = detail.groups.flatMap((group: { items: { id: number; productId: number }[] }) => group.items);
  const { id: itemId } = bought.find((item: { productId: number }) => item.productId === member);
  expect((await send("get", `/api/order-items/${itemId}/cancel-preview`)).body.refundAmount).toBe(12000);
  expect((await send("post", `/api/order-items/${itemId}/cancel`)).status).toBeLessThan(300);

  const { id: userId } = (await send("get", "/api/users/me")).body;
  const noticeId = await insert("notifications", { user_id: userId, type: "ORDER", title: "발송", content: "출발" });
  expect((await send("get", "/api/notifications/unread-count")).body.unreadCount).toBeGreaterThan(0);
  expect((await send("patch", `/api/notifications/${noticeId}`)).status).toBe(204);
  expect((await send("patch", "/api/notifications")).status).toBe(204);
  expect((await send("get", "/api/notifications/unread-count")).body.unreadCount).toBe(0);
});
