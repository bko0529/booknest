import bcrypt from "bcrypt";
import type { RowDataPacket } from "mysql2";
import request from "supertest";
import { afterAll, beforeEach, expect, it } from "vitest";
import { app } from "../src/app.ts";
import { pool, withTransaction } from "../src/db.ts";
import { insertUser } from "../src/modules/users/users.repository.ts";
import { addBook, addMemberBook, addNew, insert, resetDb } from "./book-fixtures.ts";

// 앱 화면이 부르는 순서대로, 쿠키 없이 앱 토큰만으로 반품, 분쟁, 리뷰를 처리한다. 자세한 규칙은 기능마다 있는 테스트에서 확인한다.
const password = "Test1234!";
const passwordHash = await bcrypt.hash(password, 4);
const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(100)]);
let count = 0;
let buyer: string;
let seller: string;
let addressId: number;
let book: number;
let sellerId: number;

const send = (method: "get" | "post" | "delete", path: string, body?: object, token = buyer) =>
  request(app)[method](path).set("Authorization", `Bearer ${token}`).send(body);
// 앱은 사진과 글을 함께 보낸다.
function form(method: "post" | "put", path: string, values: Record<string, string>, token = buyer) {
  const req = request(app)[method](path).set("Authorization", `Bearer ${token}`);
  for (const [name, value] of Object.entries(values)) req.field(name, value);
  return req.attach("images", jpg, { filename: "photo", contentType: "image/jpeg" });
}

async function addUser(nickname: string, role: "USER" | "ADMIN" = "USER"): Promise<{ id: number; email: string }> {
  const email = `appclaim${++count}@example.com`;
  const phone = `0107${String(count).padStart(7, "0")}`;
  const id = await withTransaction((conn) =>
    insertUser(conn, { email, passwordHash, name: "김회원", nickname, phone, birthDate: "2000-01-02", role, pointBalance: 0 }),
  );
  return { id, email };
}
async function join(nickname: string): Promise<{ id: number; token: string }> {
  const { id, email } = await addUser(nickname);
  const res = await request(app).post("/api/auth/login").send({ email, password, client: "APP" });
  return { id, token: res.body.token };
}
// 관리자는 웹에서만 로그인할 수 있어서 쿠키를 쓴다.
async function joinAdmin(): Promise<string> {
  const { email } = await addUser("관리자", "ADMIN");
  const res = await request(app).post("/api/auth/login").send({ email, password });
  return res.headers["set-cookie"]![0]!.split(";")[0]!;
}

// 결제하고 배송까지 끝난 주문의 주문 상품 번호를 돌려준다.
async function buy(productId: number): Promise<number> {
  const order = (await send("post", "/api/orders", {
    items: [{ productId, quantity: 1 }], addressId, recipient: "이구매", phone: "0212345678", point: 0,
  })).body;
  await send("post", `/api/orders/${order.id}/pay`, { paymentKey: `mock-card-${order.orderNo}` });
  await pool.query(
    `UPDATE deliveries SET status = 'DELIVERED', carrier = '한진택배', tracking_no = '111122223333',
            shipped_at = NOW(), delivered_at = NOW() WHERE order_id = ?`,
    [order.id],
  );
  const [items] = await pool.query<RowDataPacket[]>("SELECT id FROM order_items WHERE order_id = ?", [order.id]);
  return items[0]!.id;
}

beforeEach(async () => {
  await resetDb();
  const people = [await join("앱구매"), await join("앱판매")] as const;
  [buyer, seller] = [people[0].token, people[1].token];
  sellerId = people[1].id;
  addressId = await insert("addresses", {
    user_id: people[0].id, recipient: "김수령", phone: "01012345678", zipcode: "00101", address: "달빛로 1", address_detail: "101호",
  });
  book = await addBook("느린 산책");
});
afterAll(() => pool.end());

it("앱 토큰으로 환불 금액을 보고 반품을 요청한다", async () => {
  const item = await buy(await addNew(book));
  const { orderId, ...preview } = (await send("get", `/api/order-items/${item}/return-preview`)).body;
  expect(preview).toMatchObject({ type: "NEW", quantity: 1, sellerFault: { itemsAmount: 18000 }, changeOfMind: { itemsAmount: 18000 } });
  const asked = await form("post", `/api/order-items/${item}/return-requests`, { reason: "DEFECT", detail: "찢어져 있어요." });
  expect(asked.status).toBe(201);
  const { groups } = (await send("get", `/api/orders/${orderId}`)).body;
  expect(groups[0].items).toMatchObject([{ returnStatus: "REQUESTED", canReturn: false }]);
});

it("앱 토큰으로 분쟁을 신고하고, 소명하고, 사진을 보고, 상품을 돌려보낸다", async () => {
  const item = await buy(await addMemberBook(book, { seller_id: sellerId }));
  expect((await send("get", `/api/order-items/${item}/dispute-preview`)).body.reasons).toContain("GRADE_MISMATCH");
  const opened = await form("post", `/api/order-items/${item}/disputes`, { reason: "GRADE_MISMATCH", detail: "낙서가 많아요." });
  expect(opened.status).toBe(201);
  const path = `/api/disputes/${opened.body.id}`;

  const seen = (await send("get", path, undefined, seller)).body;
  expect(seen).toMatchObject({ role: "SELLER", status: "REPLY_WAIT", canReply: true, imageUrls: [expect.any(String)] });
  // 사진은 두 회원과 관리자만 볼 수 있어서 앱도 토큰을 함께 보낸다.
  expect((await send("get", seen.imageUrls[0], undefined, seller)).status).toBe(200);
  expect((await request(app).get(seen.imageUrls[0])).status).toBe(401);

  expect((await form("post", `${path}/reply`, { reply: "설명에 적었어요." }, seller)).status).toBe(204);
  const judged = await request(app).post(`/api/admin/disputes/${opened.body.id}/refund`).set("Cookie", await joinAdmin()).send({});
  expect(judged.status).toBeLessThan(300);
  expect((await send("get", path)).body).toMatchObject({ role: "BUYER", status: "RETURN_WAIT", canSendBack: true });
  const { carriers } = (await send("get", "/api/carriers")).body;
  const sent = await send("post", `${path}/return-shipment`, { carrier: carriers[0], trackingNo: "999988887777" });
  expect(sent.status).toBe(204);
  expect((await send("get", path)).body).toMatchObject({ canSendBack: false, returnTrackingNo: "999988887777" });
});

it("앱 토큰으로 리뷰를 쓰고 고치고 지운다", async () => {
  const mine = async () => (await send("get", `/api/books/${book}/reviews/mine`)).body;
  const item = await buy(await addNew(book));
  expect((await mine()).status).toBe("NOT_CONFIRMED");
  expect((await send("post", `/api/order-items/${item}/confirm`, {})).status).toBeLessThan(300);
  expect((await mine()).status).toBe("WRITABLE");

  expect((await form("post", `/api/books/${book}/reviews`, { rating: "4", content: "좋아요." })).status).toBe(201);
  const { review } = await mine();
  const changes = { rating: "5", content: "다시 읽어도 좋아요.", keepImageUrls: review.imageUrls[0] };
  expect((await form("put", `/api/reviews/${review.id}`, changes)).status).toBe(204);
  expect((await mine()).review).toMatchObject({ rating: 5, imageUrls: [review.imageUrls[0], expect.any(String)] });
  expect((await send("delete", `/api/reviews/${review.id}`)).status).toBe(204);
  expect((await mine()).status).toBe("WRITABLE");
});
