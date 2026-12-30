import bcrypt from "bcrypt";
import request from "supertest";
import { afterAll, beforeEach, expect, it } from "vitest";
import { app } from "../src/app.ts";
import { pool, withTransaction } from "../src/db.ts";
import { insertUser } from "../src/modules/users/users.repository.ts";
import { addBook, insert, resetDb } from "./book-fixtures.ts";

// 앱 화면이 부르는 순서대로, 쿠키 없이 앱 토큰만으로 책을 판다. 자세한 규칙은 기능마다 있는 테스트에서 확인한다.
const ISBN = "9788900000077";
const password = "Test1234!";
const passwordHash = await bcrypt.hash(password, 4);
const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(100)]);
let count = 0;
let seller: string;
let buyer: string;
let addressId: number;

const send = (method: "get" | "post" | "put" | "delete", path: string, body?: object, token = seller) =>
  request(app)[method](path).set("Authorization", `Bearer ${token}`).send(body);

async function join(nickname: string): Promise<{ id: number; token: string }> {
  const email = `appsell${++count}@example.com`;
  const phone = `0106${String(count).padStart(7, "0")}`;
  const id = await withTransaction((conn) =>
    insertUser(conn, { email, passwordHash, name: "김회원", nickname, phone, birthDate: "2000-01-02", role: "USER", pointBalance: 0 }),
  );
  const res = await request(app).post("/api/auth/login").send({ email, password, client: "APP" });
  return { id, token: res.body.token };
}
const addAddress = (userId: number) =>
  insert("addresses", { user_id: userId, recipient: "김수령", phone: "01012345678", zipcode: "00101", address: "달빛로 1", address_detail: "101호" });

beforeEach(async () => {
  await resetDb();
  const one = await join("앱판매");
  const two = await join("앱구매");
  [seller, buyer] = [one.token, two.token];
  addressId = await addAddress(one.id);
  const book = await addBook("느린 산책", { isbn: ISBN, list_price: 20000 });
  await insert("buyback_prices", { book_id: book, grade: "BEST", price: 12000 });
});
afterAll(() => pool.end());

it("앱 토큰으로 가격을 비교하고 매입을 신청하고 취소한다", async () => {
  const found = await send("get", `/api/book-lookups?query=${ISBN}`);
  expect(found.body.books).toMatchObject([{ isbn: ISBN, listPrice: 20000 }]);
  const compared = await send("get", `/api/sell-comparisons?isbn=${ISBN}&grade=BEST`);
  expect(compared.body).toMatchObject({ booknest: { unavailable: null, cash: 12000, point: 13200 }, member: null });
  const quote = await send("get", `/api/buyback-quotes?isbn=${ISBN}`);
  expect(quote.body).toMatchObject({ unavailable: null, prices: { BEST: 12000, GOOD: null } });

  const items = [{ isbn: ISBN, grade: "BEST", price: 12000 }];
  const { id } = (await send("post", "/api/buyback-requests", { items, addressId, payoutMethod: "POINT" })).body;
  expect((await send("get", "/api/buyback-requests?page=1")).body).toMatchObject({ total: 1, requests: [{ id, status: "PICKUP_WAIT" }] });
  expect((await send("get", `/api/buyback-requests/${id}`)).body).toMatchObject({ canReply: false, items: [{ expectedPrice: 12000 }] });
  expect((await send("post", `/api/buyback-requests/${id}/cancel`, {})).status).toBeLessThan(300);
  expect((await send("get", `/api/buyback-requests/${id}`)).body.status).toBe("CANCELED");
});

it("앱 토큰으로 판매 등록, 수정, 발송, 판매·정산 내역 확인, 삭제를 한다", async () => {
  expect((await send("get", "/api/member-products/seller-status")).body).toEqual({ hasAccount: false, restrictedUntil: null });
  const account = { bankName: "신한은행", accountNumber: "110-123-456789", accountHolder: "김회원" };
  expect((await send("put", "/api/users/me/settlement-account", account)).status).toBe(200);
  expect((await send("get", `/api/recent-trades?isbn=${ISBN}`)).body.grades).toEqual([]);

  // 앱은 사진과 글을 함께 보낸다.
  const form = (method: "post" | "put", path: string, values: Record<string, string>) => {
    const req = request(app)[method](path).set("Authorization", `Bearer ${seller}`);
    for (const [name, value] of Object.entries(values)) req.field(name, value);
    return req.attach("images", jpg, { filename: "photo", contentType: "image/jpeg" });
  };
  const values = { grade: "GOOD", description: "깨끗해요.", ownerNote: "", price: "9000", shippingFee: "3000", acceptsOffers: "false" };
  const sold = (await form("post", "/api/member-products", { isbn: ISBN, ...values })).body.id;
  const kept = (await form("post", "/api/member-products", { isbn: ISBN, ...values })).body.id;
  const { imageUrls } = (await send("get", `/api/member-products/${kept}`)).body;
  const changed = { ...values, price: "8000", keepImageUrls: imageUrls[0] };
  expect((await form("put", `/api/member-products/${kept}`, changed)).status).toBe(204);
  expect((await send("get", `/api/member-products/${kept}`)).body).toMatchObject({ price: 8000, imageUrls: [imageUrls[0], expect.any(String)] });
  expect((await send("put", "/api/users/me/bundle-discount", { amount: 1000 })).status).toBeLessThan(300);
  expect((await send("get", "/api/users/me/bundle-discount")).body).toEqual({ amount: 1000 });

  const buyerId = (await send("get", "/api/users/me", undefined, buyer)).body.id;
  const recipient = { recipient: "이구매", phone: "010-1234-5678" };
  const order = (await send("post", "/api/orders", {
    ...recipient, addressId: await addAddress(buyerId), items: [{ productId: sold, quantity: 1 }], point: 0,
  }, buyer)).body;
  await send("post", `/api/orders/${order.id}/pay`, { paymentKey: `mock-card-${order.orderNo}` }, buyer);

  const { carriers } = (await send("get", "/api/carriers")).body;
  const { deliveries } = (await send("get", "/api/deliveries?page=1")).body;
  expect(deliveries).toMatchObject([{ orderNo: order.orderNo, recipient: "이구매" }]);
  const itemIds = deliveries[0].items.map((item: { id: number }) => item.id);
  const shipped = await send("post", `/api/deliveries/${deliveries[0].id}/ship`, { carrier: carriers[0], trackingNo: "123456789012", itemIds });
  expect(shipped.status).toBeLessThan(300);
  expect((await send("get", "/api/sales?page=1")).body).toMatchObject({ total: 1, sales: [{ status: "SHIPPING", saleAmount: 9000 }] });

  await pool.query("UPDATE deliveries SET status = 'DELIVERED', delivered_at = NOW() WHERE id = ?", [deliveries[0].id]);
  expect((await send("post", `/api/order-items/${itemIds[0]}/confirm`, {}, buyer)).status).toBeLessThan(300);
  const settled = (await send("get", "/api/settlements?status=SCHEDULED&page=1")).body;
  expect(settled).toMatchObject({ total: 1, counts: { SCHEDULED: 1, DONE: 0, HOLD: 0 }, settlements: [{ saleAmount: 9000, fee: 900, amount: 11100 }] });

  expect((await send("delete", `/api/member-products/${kept}`)).status).toBe(204);
  const mine = (await send("get", "/api/member-products?page=1")).body;
  expect(mine).toMatchObject({ total: 1, products: [{ id: sold, status: "CONFIRMED" }] });
});
