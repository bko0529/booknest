import { existsSync, readdirSync, rmSync } from "node:fs";
import bcrypt from "bcrypt";
import type { RowDataPacket } from "mysql2";
import request from "supertest";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.ts";
import { pool, withTransaction } from "../src/db.ts";
import * as courier from "../src/external/courier.ts";
import * as payment from "../src/external/payment.ts";
import { insertUser } from "../src/modules/users/users.repository.ts";
import { uploadFolder } from "../src/uploads.ts";
import { addBook, addBuybackBook, addMemberBook, addNew, insert, resetDb } from "./book-fixtures.ts";

vi.mock("../src/external/payment.ts", async (original) => {
  const real = await original<typeof payment>();
  return { ...real, refundPayment: vi.fn(real.refundPayment) };
});
vi.mock("../src/external/courier.ts", async (original) => {
  const real = await original<typeof courier>();
  return { ...real, requestPickup: vi.fn(real.requestPickup) };
});

const password = "Test1234!";
const passwordHash = await bcrypt.hash(password, 4);
const refund = vi.mocked(payment.refundPayment);
const pickup = vi.mocked(courier.requestPickup);
const folder = uploadFolder("returns");
const saved = () => (existsSync(folder) ? readdirSync(folder) : []);
const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(100, 1)]);
const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(100, 1)]);
const webp = Buffer.from("RIFF0000WEBPVP8 ");

let phone = 1000_0000;
let me: number;
let addressId: number;
let cookie: string;
let admin: string;
let book: number;

const rows = async (sql: string, values: unknown[] = []) => (await pool.query<RowDataPacket[]>(sql, values))[0];
const one = async (sql: string, values: unknown[] = []): Promise<RowDataPacket> => (await rows(sql, values))[0]!;
const itemOf = (id: number) => one("SELECT status, refund_amount, refund_point FROM order_items WHERE id = ?", [id]);
const product = (id: number) => one("SELECT status, stock FROM products WHERE id = ?", [id]);
const balance = async () => (await one("SELECT point_balance AS n FROM users WHERE id = ?", [me])).n;
const fee = async () => (await one("SELECT shipping_fee AS n FROM deliveries")).n;

const post = (path: string, body: object = {}, who = cookie) => request(app).post(path).set("Cookie", who).send(body);
const get = (path: string, who = cookie) => request(app).get(path).set("Cookie", who);
const manage = (id: number, action: string, body: object = {}) =>
  post(`/api/admin/return-requests/${id}/${action}`, body, admin);

function ask(itemId: number, { reason = "DEFECT", detail = "표지가 찢어졌어요.", images = [jpg] } = {}, who = cookie) {
  const form = request(app).post(`/api/order-items/${itemId}/return-requests`).set("Cookie", who);
  form.field("reason", reason).field("detail", detail);
  images.forEach((image, i) => form.attach("images", image, `내 사진 ${i}.jpg`));
  return form;
}

async function login(email: string, role: "USER" | "ADMIN", nickname: string): Promise<[number, string]> {
  const id = await withTransaction((conn) =>
    insertUser(conn, {
      email, passwordHash, name: "김회원", nickname, phone: `010${++phone}`,
      birthDate: "2000-01-02", role, pointBalance: 30000,
    }),
  );
  const res = await request(app).post("/api/auth/login").send({ email, password });
  return [id, res.headers["set-cookie"]![0]!.split(";")[0]!];
}

// 결제하고 배송까지 끝난 주문을 만들고, 주문 상품 번호를 상품 순서대로 돌려준다.
async function receive(lines: [productId: number, quantity: number][], point = 0): Promise<number[]> {
  const items = lines.map(([productId, quantity]) => ({ productId, quantity }));
  const { body } = await post("/api/orders", { items, addressId, recipient: "이수령", phone: "0212345678", point });
  if (body.status !== "PAID") await post(`/api/orders/${body.id}/pay`, { paymentKey: `mock-card-${body.orderNo}` });
  await pool.query("UPDATE deliveries SET status = 'DELIVERED', delivered_at = NOW() WHERE order_id = ?", [body.id]);
  const ordered = await rows("SELECT id, product_id FROM order_items WHERE order_id = ?", [body.id]);
  return lines.map(([productId]) => ordered.find((row) => row.product_id === productId)!.id);
}

async function complete(itemId: number, reason: string, resellable = true): Promise<void> {
  const { body } = await ask(itemId, { reason });
  expect((await manage(body.id, "approve")).status).toBe(204);
  expect((await manage(body.id, "complete", { resellable })).status).toBe(204);
}

beforeEach(async () => {
  await resetDb();
  rmSync(folder, { recursive: true, force: true });
  [me, cookie] = await login("return@example.com", "USER", "반품왕");
  [, admin] = await login("admin@example.com", "ADMIN", "관리자");
  addressId = await insert("addresses", {
    user_id: me, recipient: "김수령", phone: "01012345678", zipcode: "00101", address: "달빛로 1", address_detail: "101호",
  });
  book = await addBook("달빛 서점");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.mocked(console.error).mockRestore();
  refund.mockClear();
  pickup.mockClear();
});
afterAll(async () => {
  rmSync(folder, { recursive: true, force: true });
  await pool.end();
});

describe("반품 요청 (FR-PO-04)", () => {
  it("사진과 함께 접수하고, 주문 상세와 관리자 목록에 보여준다", async () => {
    const [item] = await receive([[await addNew(book, "ON_SALE", 9000), 2]], 1000);
    const preview = (await get(`/api/order-items/${item}/return-preview`)).body;
    expect(preview).toEqual({
      orderId: expect.any(Number), title: "달빛 서점", type: "NEW", quantity: 2,
      changeOfMind: { itemsAmount: 18000, discountDeduction: 0, shippingRefund: 0, shippingDeduction: 2500, refundPoint: 1000, refundAmount: 14500 },
      sellerFault: { itemsAmount: 18000, discountDeduction: 0, shippingRefund: 2500, shippingDeduction: 0, refundPoint: 1000, refundAmount: 19500 },
    });
    const before = (await get(`/api/orders/${preview.orderId}`)).body.groups[0].items[0];
    expect(before).toMatchObject({ status: "DELIVERED", canReturn: true, returnStatus: null });

    const res = await ask(item!, { detail: "  표지가 찢어졌어요.  ", images: [jpg, png, webp] });
    expect(res.status).toBe(201);
    expect(await itemOf(item!)).toMatchObject({ status: "RETURN_REQUESTED", refund_amount: null });
    expect(saved().map((name) => name.split(".")[1]).sort()).toEqual(["jpg", "png", "webp"]);
    const after = (await get(`/api/orders/${preview.orderId}`)).body.groups[0].items[0];
    expect(after).toMatchObject({ status: "RETURN_REQUESTED", canReturn: false, returnStatus: "REQUESTED" });

    const list = (await get("/api/admin/return-requests", admin)).body;
    expect(list).toMatchObject({ total: 1, page: 1 });
    expect(list.requests[0]).toMatchObject({
      id: res.body.id, nickname: "반품왕", title: "달빛 서점", quantity: 2, payAmount: 19500, paymentMethod: "신용카드",
      reason: "DEFECT", status: "REQUESTED",
    });
    const detail = (await get(`/api/admin/return-requests/${res.body.id}`, admin)).body;
    expect(detail).toMatchObject({ detail: "표지가 찢어졌어요.", estimate: preview.sellerFault });
    expect(detail.userId).toBeUndefined();
    expect(detail.imageUrls).toHaveLength(3);
    const image = await get(detail.imageUrls[0], admin);
    expect([image.status, image.headers["content-type"], image.headers["x-content-type-options"]]).toEqual([
      200, "image/jpeg", "nosniff",
    ]);
    expect(image.body).toEqual(jpg);
    expect((await get(detail.imageUrls[0])).status).toBe(403);
  });

  it("단순 변심은 사진 없이, 다른 사유는 사진이 있어야 요청할 수 있다", async () => {
    const [a, b] = await receive([[await addNew(book), 1], [await addBuybackBook(book), 1]]);
    expect((await ask(a!, { reason: "CHANGE_OF_MIND", images: [] })).status).toBe(201);
    for (const reason of ["DEFECT", "WRONG_ITEM", "GRADE_MISMATCH"]) {
      const res = await ask(b!, { reason, images: [] });
      expect([res.status, res.body.code]).toEqual([400, "IMAGE_REQUIRED"]);
    }
  });

  it("사진은 3장, 4MB, 정해진 형식까지만 받고, 잘못되면 저장하지 않는다", async () => {
    const [item] = await receive([[await addNew(book), 1]]);
    const big = (bytes: number) => Buffer.concat([jpg, Buffer.alloc(bytes - jpg.length)]);
    const text = Buffer.from("<script>alert(1)</script>");
    for (const images of [[jpg, jpg, jpg, jpg], [big(4 * 1024 * 1024 + 1)], [text], [jpg, text]]) {
      const res = await ask(item!, { images });
      expect([res.status, res.body.code]).toEqual([400, "INVALID_IMAGE"]);
    }
    expect(saved()).toEqual([]);
    expect(await itemOf(item!)).toMatchObject({ status: "ORDERED" });
    expect((await ask(item!, { images: [big(4 * 1024 * 1024)] })).status).toBe(201);
  });

  it("사유와 상세 사유를 확인한다", async () => {
    const [item] = await receive([[await addNew(book), 1]]);
    for (const input of [{ reason: "ETC" }, { detail: "  " }, { detail: "가".repeat(301) }]) {
      expect((await ask(item!, input)).status).toBe(400);
    }
    expect((await post(`/api/order-items/${item}/return-requests`, {})).status).toBe(400);
    expect((await ask(item!, { detail: "가".repeat(300) })).status).toBe(201);
  });

  it("배송완료 후 7일 안에만 요청할 수 있다", async () => {
    const [item] = await receive([[await addNew(book), 1]]);
    const code = async () => (await get(`/api/order-items/${item}/return-preview`)).body.code;
    await pool.query("UPDATE deliveries SET delivered_at = NOW() - INTERVAL 7 DAY - INTERVAL 1 MINUTE");
    expect(await code()).toBe("RETURN_PERIOD_OVER");
    expect((await ask(item!)).body.code).toBe("RETURN_PERIOD_OVER");
    expect(saved()).toEqual([]);
    await pool.query("UPDATE deliveries SET delivered_at = NOW() - INTERVAL 7 DAY + INTERVAL 1 MINUTE");
    expect(await code()).toBeUndefined();
    await pool.query("UPDATE order_items SET status = 'CONFIRMED'");
    expect(await code()).toBe("RETURN_PERIOD_OVER");
    await pool.query("UPDATE order_items SET status = 'ORDERED'");
    for (const status of ["READY", "PREPARING", "SHIPPED", "SHIPPING"]) {
      await pool.query("UPDATE deliveries SET status = ?", [status]);
      expect((await ask(item!)).body.code).toBe("NOT_DELIVERED");
    }
  });

  it("회원 중고는 분쟁 신고로 안내하고, 다른 회원의 상품은 요청할 수 없다", async () => {
    const [mine] = await receive([[await addMemberBook(book), 1]]);
    expect((await ask(mine!)).body.code).toBe("MEMBER_PRODUCT");
    const [, other] = await login("other@example.com", "USER", "다른회원님");
    expect((await ask(mine!, {}, other)).status).toBe(404);
    expect((await get(`/api/order-items/${mine}/return-preview`, other)).status).toBe(404);
    expect((await ask(mine!, {}, "")).status).toBe(401);
    expect(saved()).toEqual([]);
  });

  it("동시에 여러 번 요청해도 하나만 접수하고 남은 사진을 지운다", async () => {
    const [item] = await receive([[await addNew(book), 1]]);
    const results = await Promise.all([1, 2, 3, 4].map(() => ask(item!)));
    expect(results.map((res) => res.status).sort()).toEqual([201, 409, 409, 409]);
    expect(await rows("SELECT id FROM return_requests")).toHaveLength(1);
    expect(saved()).toHaveLength(1);
    expect((await ask(item!)).body.code).toBe("ALREADY_REQUESTED");
  });
});

describe("반품 처리 (FR-MF-08)", () => {
  it("승인하면 회수를 접수하고, 검수가 끝나면 환불한다", async () => {
    const id = await addNew(book, "ON_SALE", 10000);
    const [item] = await receive([[id, 2]], 2000);
    const { body } = await ask(item!, { reason: "CHANGE_OF_MIND", images: [] });
    expect((await manage(body.id, "complete", { resellable: true })).status).toBe(409);
    expect((await manage(body.id, "approve")).status).toBe(204);
    expect(pickup).toHaveBeenCalledExactlyOnceWith({
      requestId: `return-${body.id}`, name: "이수령", phone: "0212345678", zipcode: "00101", address: "달빛로 1 101호",
    });
    expect((await manage(body.id, "approve")).status).toBe(409);
    expect((await manage(body.id, "reject", { rejectReason: "늦은 거절" })).status).toBe(409);
    expect(refund).not.toHaveBeenCalled();

    expect((await manage(body.id, "complete", {})).status).toBe(400);
    expect((await manage(body.id, "complete", { resellable: true })).status).toBe(204);
    // 20,000원 - 적립금 2,000원 - 무료였던 왕복 배송비 5,000원
    expect(refund).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ amount: 13000, requestId: `return-${body.id}` }),
    );
    expect(await itemOf(item!)).toEqual({ status: "REFUNDED", refund_amount: 13000, refund_point: 2000 });
    expect(await product(id)).toMatchObject({ stock: 10 });
    expect(await balance()).toBe(30000);
    const detail = (await get(`/api/admin/return-requests/${body.id}`, admin)).body;
    expect(detail).toMatchObject({ status: "COMPLETED", refundAmount: 13000, refundPoint: 2000, estimate: null });
    const titles = (await get("/api/notifications")).body.notifications.map((n: { title: string }) => n.title);
    expect(titles).toEqual(["환불 완료", "반품 승인"]);
  });

  it("거절하면 사유를 보여주고 배송완료로 돌아가며, 다시 요청할 수 있다", async () => {
    const [item] = await receive([[await addNew(book), 1]]);
    const { body } = await ask(item!);
    expect((await manage(body.id, "reject", { rejectReason: " " })).status).toBe(400);
    expect((await manage(body.id, "reject", { rejectReason: "사진에서 흠을 찾지 못했습니다." })).status).toBe(204);
    expect((await manage(body.id, "approve")).status).toBe(409);
    expect(pickup).not.toHaveBeenCalled();
    const { order_id: orderId } = await one("SELECT order_id FROM order_items WHERE id = ?", [item]);
    const read = async () => (await get(`/api/orders/${orderId}`)).body.groups[0].items[0];
    expect(await read()).toMatchObject({
      status: "DELIVERED", canReturn: true, returnStatus: "REJECTED", rejectReason: "사진에서 흠을 찾지 못했습니다.",
    });
    expect((await ask(item!)).status).toBe(201);
    expect(await read()).toMatchObject({ status: "RETURN_REQUESTED", returnStatus: "REQUESTED", rejectReason: null });
  });

  it("직매입 중고는 다시 판매하고, 불량품은 재고와 판매 목록에 넣지 않는다", async () => {
    const [fresh, good, bad] = [await addNew(book), await addBuybackBook(book), await addBuybackBook(book)];
    const items = await receive([[fresh, 1], [good, 1], [bad, 1]]);
    await complete(items[0]!, "DEFECT", false);
    await complete(items[1]!, "GRADE_MISMATCH", true);
    await complete(items[2]!, "DEFECT", false);
    expect(await product(fresh)).toMatchObject({ stock: 9 });
    expect(await product(good)).toMatchObject({ status: "ON_SALE" });
    expect(await product(bad)).toMatchObject({ status: "SOLD" });
  });

  it("같은 배송에서 단순 변심이 이어지면 처음 배송비는 한 번만 뺀다", async () => {
    const items = await receive([[await addNew(book, "ON_SALE", 12000), 1], [await addBuybackBook(book, { price: 9000 }), 1]]);
    await complete(items[0]!, "CHANGE_OF_MIND");
    expect(await itemOf(items[0]!)).toMatchObject({ refund_amount: 7000 });
    expect(await fee()).toBe(2500);
    await complete(items[1]!, "CHANGE_OF_MIND");
    expect(await itemOf(items[1]!)).toMatchObject({ refund_amount: 6500 });
    expect(await fee()).toBe(2500);
  });

  it("판매한 쪽의 잘못으로 모두 환불될 때만 처음 받은 배송비를 돌려준다", async () => {
    const buy = async () =>
      receive([[await addNew(await addBook("새 책"), "ON_SALE", 6000), 1], [await addBuybackBook(book, { price: 7000 }), 1]]);
    const all = await buy();
    await complete(all[0]!, "WRONG_ITEM");
    await complete(all[1]!, "DEFECT");
    expect([(await itemOf(all[0]!)).refund_amount, (await itemOf(all[1]!)).refund_amount]).toEqual([6000, 9500]);
    const mixed = await buy();
    await complete(mixed[0]!, "CHANGE_OF_MIND");
    await complete(mixed[1]!, "DEFECT");
    expect([(await itemOf(mixed[0]!)).refund_amount, (await itemOf(mixed[1]!)).refund_amount]).toEqual([3500, 7000]);
    const canceled = await buy();
    await pool.query("UPDATE order_items SET status = 'CANCELED', refund_amount = 6000 WHERE id = ?", [canceled[0]]);
    await complete(canceled[1]!, "DEFECT");
    expect(await itemOf(canceled[1]!)).toMatchObject({ refund_amount: 9500 });
  });

  it("회수를 접수하지 못하면 승인하지 않는다", async () => {
    const [item] = await receive([[await addNew(book), 1]]);
    const { body } = await ask(item!);
    pickup.mockRejectedValueOnce(new Error("연결 실패"));
    expect((await manage(body.id, "approve")).status).toBe(500);
    expect(await one("SELECT status FROM return_requests")).toEqual({ status: "REQUESTED" });
    expect((await manage(body.id, "approve")).status).toBe(204);
  });

  it("환불하지 못하면 검수 전으로 되돌리고, 여러 번 눌러도 한 번만 환불한다", async () => {
    const id = await addNew(book, "ON_SALE", 20000);
    const [item] = await receive([[id, 1]], 1000);
    const { body } = await ask(item!, { reason: "CHANGE_OF_MIND" });
    await manage(body.id, "approve");
    refund.mockRejectedValueOnce(new Error("연결 실패"));
    expect((await manage(body.id, "complete", { resellable: true })).status).toBe(500);
    expect(await itemOf(item!)).toEqual({ status: "RETURN_REQUESTED", refund_amount: null, refund_point: null });
    expect(await one("SELECT status FROM return_requests")).toEqual({ status: "APPROVED" });
    expect([await fee(), await balance(), (await product(id)).stock]).toEqual([0, 29000, 9]);

    refund.mockClear();
    const results = await Promise.all([1, 2, 3].map(() => manage(body.id, "complete", { resellable: true })));
    expect(results.map((res) => res.status).sort()).toEqual([204, 409, 409]);
    expect(refund).toHaveBeenCalledTimes(1);
    expect([await balance(), (await product(id)).stock]).toEqual([30000, 10]);
  });

  it("승인과 거절을 동시에 누르면 하나만 처리한다", async () => {
    const [item] = await receive([[await addNew(book), 1]]);
    const { body } = await ask(item!);
    const results = await Promise.all([manage(body.id, "approve"), manage(body.id, "reject", { rejectReason: "거절" })]);
    expect(results.map((res) => res.status).sort()).toEqual([204, 409]);
  });
});

describe("주문 클레임 목록 (FR-MF-07)", () => {
  it("취소와 반품을 나눠서 보여주고, 처리할 반품을 오래된 것부터 먼저 보여준다", async () => {
    const lines: [number, number][] = [];
    for (let i = 0; i < 4; i++) lines.push([await addBuybackBook(book), 1]);
    const items = await receive(lines);
    await pool.query("UPDATE order_items SET status = 'CANCELED', refund_amount = 10000, refund_point = 0 WHERE id = ?", [items[0]]);
    const ids: number[] = [];
    for (const item of items.slice(1)) ids.push((await ask(item)).body.id);
    await manage(ids[0]!, "reject", { rejectReason: "거절" });

    const canceled = (await get("/api/admin/canceled-items", admin)).body;
    expect(canceled).toMatchObject({ total: 1, items: [{ itemId: items[0], refundAmount: 10000, nickname: "반품왕" }] });
    const { requests } = (await get("/api/admin/return-requests", admin)).body;
    expect(requests.map((r: { id: number }) => r.id)).toEqual([ids[1], ids[2], ids[0]]);
    expect((await get("/api/admin/return-requests?page=2", admin)).body).toMatchObject({ requests: [], total: 3 });
  });

  it("관리자만 쓸 수 있고, 없는 요청과 사진은 404이다", async () => {
    const paths = ["canceled-items", "return-requests", "return-requests/1", "return-images/a.jpg"];
    for (const path of paths) expect((await get(`/api/admin/${path}`)).status).toBe(403);
    expect((await post("/api/admin/return-requests/1/approve")).status).toBe(403);
    for (const path of ["return-requests/999", "return-images/a.jpg", "return-images/..%2F..%2Fpackage.json", `return-images/${"0".repeat(36)}.jpg`]) {
      expect((await get(`/api/admin/${path}`, admin)).status).toBe(404);
    }
    expect((await manage(999, "approve")).status).toBe(404);
  });
});
