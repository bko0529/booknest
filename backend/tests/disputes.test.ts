import { existsSync, readdirSync, rmSync } from "node:fs";
import bcrypt from "bcrypt";
import type { RowDataPacket } from "mysql2";
import request from "supertest";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.ts";
import { pool, withTransaction } from "../src/db.ts";
import * as courier from "../src/external/courier.ts";
import * as payment from "../src/external/payment.ts";
import { expireReplies } from "../src/modules/disputes/disputes.repository.ts";
import { refundReturnedDisputes, settleExpiredReturns } from "../src/modules/disputes/disputes.service.ts";
import { confirmDeliveredItems } from "../src/modules/orders/order-confirm.service.ts";
import { insertUser } from "../src/modules/users/users.repository.ts";
import { uploadFolder } from "../src/uploads.ts";
import { addBook, addMemberBook, addNew, insert, resetDb } from "./book-fixtures.ts";

vi.mock("../src/external/payment.ts", async (original) => {
  const real = await original<typeof payment>();
  return { ...real, refundPayment: vi.fn(real.refundPayment) };
});
vi.mock("../src/external/courier.ts", async (original) => {
  const real = await original<typeof courier>();
  return { ...real, trackDelivery: vi.fn(real.trackDelivery) };
});

const password = "Test1234!";
const passwordHash = await bcrypt.hash(password, 4);
const refund = vi.mocked(payment.refundPayment);
const track = vi.mocked(courier.trackDelivery);
const folder = uploadFolder("disputes");
const saved = () => (existsSync(folder) ? readdirSync(folder) : []);
const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(100, 1)]);
const HOUR = 1;
const DAY = 24 * HOUR;

let count = 0;
let buyer: number;
let buyerCookie: string;
let seller: number;
let sellerCookie: string;
let other: string;
let admin: string;
let addressId: number;
let book: number;

const rows = async (sql: string, values: unknown[] = []) => (await pool.query<RowDataPacket[]>(sql, values))[0];
const one = async (sql: string, values: unknown[] = []): Promise<RowDataPacket> => (await rows(sql, values))[0]!;
const get = (path: string, who = buyerCookie) => request(app).get(path).set("Cookie", who);
const post = (path: string, who = buyerCookie, body: object = {}) => request(app).post(path).set("Cookie", who).send(body);
const itemOf = (id: number) =>
  one("SELECT status, refund_amount AS refundAmount, refund_point AS refundPoint FROM order_items WHERE id = ?", [id]);
const disputeOf = (id: number) => one("SELECT * FROM disputes WHERE id = ?", [id]);
const settlements = () =>
  rows("SELECT order_item_id AS itemId, shipping_fee AS shippingFee, amount, status FROM settlements ORDER BY id");
const balance = async () => (await one("SELECT point_balance AS n FROM users WHERE id = ?", [buyer])).n;
const notices = async (userId: number) =>
  (await rows("SELECT title FROM notifications WHERE user_id = ? AND link_path LIKE '/disputes/%' ORDER BY id", [userId])).map(
    (row) => row.title,
  );
// 배송이나 분쟁의 시각을 지금부터 hours시간 전으로 바꾼다. 경계는 1분 차이로 확인한다.
const ago = (table: string, column: string, id: number, hours: number, minutes = 0) =>
  pool.query(`UPDATE ${table} SET ${column} = NOW() - INTERVAL ? MINUTE WHERE id = ?`, [hours * 60 + minutes, id]);
const deliveryId = async (itemId: number) => (await one("SELECT delivery_id AS id FROM order_items WHERE id = ?", [itemId])).id;

async function addMember(role: "USER" | "ADMIN" = "USER"): Promise<[number, string]> {
  const n = ++count;
  const email = `dispute${n}@example.com`;
  const id = await withTransaction((conn) =>
    insertUser(conn, {
      email, passwordHash, name: "김회원", nickname: `분쟁${n}`, phone: `0106${String(n).padStart(7, "0")}`,
      birthDate: "2000-01-02", role, pointBalance: 30000,
    }),
  );
  const res = await request(app).post("/api/auth/login").send({ email, password });
  return [id, res.headers["set-cookie"]![0]!.split(";")[0]!];
}

const mine = (price = 7500) => addMemberBook(book, { seller_id: seller, price, shipping_fee: 2500 });

// 결제하고 발송한 주문을 만든다. 상품 순서대로 주문 상품 번호를 돌려준다.
async function order(productIds: number[], { point = 0, delivery = "DELIVERED" } = {}): Promise<number[]> {
  const items = productIds.map((productId) => ({ productId, quantity: 1 }));
  const { body } = await post("/api/orders", buyerCookie, { items, addressId, recipient: "이수령", phone: "0212345678", point });
  const paid = await post(`/api/orders/${body.id}/pay`, buyerCookie, { paymentKey: `mock-card-${body.orderNo}` });
  expect(paid.body.status).toBe("PAID");
  await pool.query(
    `UPDATE deliveries SET status = ?, carrier = '한진택배', tracking_no = '111122223333', shipped_at = NOW(),
            delivered_at = IF(? = 'DELIVERED', NOW(), NULL) WHERE order_id = ?`,
    [delivery, delivery, body.id],
  );
  const ordered = await rows("SELECT id, product_id FROM order_items WHERE order_id = ?", [body.id]);
  return productIds.map((id) => ordered.find((row) => row.product_id === id)!.id);
}

function form(path: string, who: string, fields: Record<string, string>, images: Buffer[]) {
  const req = request(app).post(path).set("Cookie", who);
  for (const [name, value] of Object.entries(fields)) req.field(name, value);
  images.forEach((image, i) => req.attach("images", image, `내 사진 ${i}.jpg`));
  return req;
}
const open = (itemId: number, { reason = "GRADE_MISMATCH", detail = "낙서가 많아요.", images = [jpg] } = {}, who = buyerCookie) =>
  form(`/api/order-items/${itemId}/disputes`, who, { reason, detail }, images);
const reply = (id: number, text = "사진에 적어 두었습니다.", images: Buffer[] = [], who = sellerCookie) =>
  form(`/api/disputes/${id}/reply`, who, { reply: text }, images);
const judge = (id: number, action: "refund" | "settle" | "restrict-seller", who = admin) =>
  post(`/api/admin/disputes/${id}/${action}`, who);
const sendBack = (id: number, trackingNo = "999988887777", who = buyerCookie) =>
  post(`/api/disputes/${id}/return-shipment`, who, { carrier: "CJ대한통운", trackingNo });

// 신고하고 소명까지 마쳐 관리자의 판정을 기다리는 분쟁
async function judgeable(itemId: number, reason = "GRADE_MISMATCH"): Promise<number> {
  const { body } = await open(itemId, { reason });
  expect((await reply(body.id)).status).toBe(204);
  return body.id;
}

beforeEach(async () => {
  await resetDb();
  rmSync(folder, { recursive: true, force: true });
  [buyer, buyerCookie] = await addMember();
  [seller, sellerCookie] = await addMember();
  [, other] = await addMember();
  [, admin] = await addMember("ADMIN");
  addressId = await insert("addresses", {
    user_id: buyer, recipient: "김수령", phone: "01012345678", zipcode: "00101", address: "달빛로 1", address_detail: "101호",
  });
  book = await addBook("달빛 서점");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.mocked(console.error).mockRestore();
  refund.mockClear();
  track.mockReset();
});
afterAll(async () => {
  rmSync(folder, { recursive: true, force: true });
  await pool.end();
});

describe("분쟁 신고 (FR-MK-08)", () => {
  it("사진과 함께 신고하면 분쟁 중이 되고 판매 회원에게 알린다", async () => {
    const [item] = await order([await mine()]);
    const preview = (await get(`/api/order-items/${item}/dispute-preview`)).body;
    expect(preview).toEqual({
      orderId: expect.any(Number), title: "달빛 서점", reasons: ["GRADE_MISMATCH", "WRONG_BOOK", "NOT_RECEIVED"],
    });
    const orderItem = async () => (await get(`/api/orders/${preview.orderId}`)).body.groups[0].items[0];
    expect(await orderItem()).toMatchObject({ status: "DELIVERED", canDispute: true, disputeId: null });

    const res = await open(item!, { detail: "  낙서가 많아요.  ", images: [jpg, jpg, jpg, jpg, jpg] });
    expect(res.status).toBe(201);
    expect(await orderItem()).toMatchObject({
      status: "DISPUTED", canDispute: false, canConfirm: false, disputeId: res.body.id,
    });
    expect(await notices(seller)).toEqual(["분쟁 신고"]);
    expect(saved()).toHaveLength(5);

    const mineView = (await get(`/api/disputes/${res.body.id}`)).body;
    expect(mineView).toMatchObject({
      role: "BUYER", status: "REPLY_WAIT", reason: "GRADE_MISMATCH", detail: "낙서가 많아요.", canReply: false,
      canSendBack: false, orderId: preview.orderId, reply: null,
    });
    const days = (Date.parse(mineView.replyDeadline) - Date.parse(mineView.openedAt)) / 86_400_000;
    expect(days).toBeCloseTo(3, 3);
    const sellerView = (await get(`/api/disputes/${res.body.id}`, sellerCookie)).body;
    expect(sellerView).toMatchObject({ role: "SELLER", canReply: true, orderId: null });
    const sales = (await get("/api/sales", sellerCookie)).body.sales;
    expect(sales[0]).toMatchObject({ status: "DISPUTED", disputeId: res.body.id });
  });

  it("분쟁 중인 상품은 자동으로 구매확정하거나 정산하지 않는다", async () => {
    const [item] = await order([await mine()]);
    await open(item!);
    await ago("deliveries", "delivered_at", await deliveryId(item!), 8 * DAY);
    await confirmDeliveredItems();
    expect((await post(`/api/order-items/${item}/confirm`)).status).toBe(409);
    expect((await itemOf(item!)).status).toBe("DISPUTED");
    expect(await settlements()).toEqual([]);
  });

  it.each([
    [-1, 201],
    [1, 409],
  ])("배송완료 후 7일에서 %i분 지난 상품", async (minutes, status) => {
    const [item] = await order([await mine()]);
    await ago("deliveries", "delivered_at", await deliveryId(item!), 7 * DAY, minutes);
    const res = await open(item!);
    expect(res.status).toBe(status);
    if (status === 409) expect(res.body).toMatchObject({ code: "DISPUTE_PERIOD_OVER" });
  });

  it.each([
    [-1, 409],
    [1, 201],
  ])("발송 후 14일에서 %i분 지났는데 도착하지 않은 상품은 미수령으로만 신고할 수 있다", async (minutes, status) => {
    const [item] = await order([await mine()], { delivery: "SHIPPING" });
    await ago("deliveries", "shipped_at", await deliveryId(item!), 14 * DAY, minutes);
    expect((await open(item!, { reason: "WRONG_BOOK" })).body.code).toBe("NOT_DELIVERED");
    const preview = await get(`/api/order-items/${item}/dispute-preview`);
    if (status === 201) expect(preview.body.reasons).toEqual(["NOT_RECEIVED"]);
    expect((await open(item!, { reason: "NOT_RECEIVED", images: [] })).status).toBe(status);
  });

  it("미수령이 아니면 사진이 있어야 하고, 잘못된 값이면 저장하지 않는다", async () => {
    const [item] = await order([await mine()]);
    for (const reason of ["GRADE_MISMATCH", "WRONG_BOOK"]) {
      expect((await open(item!, { reason, images: [] })).body.code).toBe("IMAGE_REQUIRED");
    }
    for (const input of [
      { reason: "CHANGE_OF_MIND" }, { detail: "  " }, { detail: "가".repeat(501) },
      { images: Array(6).fill(jpg) }, { images: [jpg, Buffer.from("<script>")] },
    ]) {
      expect((await open(item!, input)).status).toBe(400);
    }
    expect(saved()).toEqual([]);
    expect((await itemOf(item!)).status).toBe("ORDERED");
    expect((await open(item!, { detail: "가".repeat(500) })).status).toBe(201);
  });

  it("신고할 수 없는 상품은 이유를 알려준다", async () => {
    const [ours, confirmed, disputed] = await order([await addNew(book), await mine(), await mine()]);
    await post(`/api/order-items/${confirmed}/confirm`);
    await open(disputed!);
    expect((await open(ours!)).body.code).toBe("NOT_MEMBER_PRODUCT");
    expect((await open(confirmed!)).body.code).toBe("DISPUTE_PERIOD_OVER");
    expect((await open(disputed!)).body.code).toBe("ALREADY_DISPUTED");
    expect((await open(disputed!, {}, other)).status).toBe(404);
    expect((await open(disputed!, {}, sellerCookie)).status).toBe(404);
    const [refunded] = await order([await mine()]);
    await pool.query("UPDATE order_items SET status = 'REFUNDED' WHERE id = ?", [refunded]);
    expect((await open(refunded!)).body.code).toBe("ALREADY_REFUNDED");
    const [ready] = await order([await mine()], { delivery: "READY" });
    expect((await open(ready!, { reason: "NOT_RECEIVED" })).body.code).toBe("NOT_DELIVERED");
  });

  it("동시에 두 번 신고해도 하나만 접수하고, 접수하지 못한 사진은 지운다", async () => {
    const [item] = await order([await mine()]);
    const results = await Promise.all([open(item!), open(item!)]);
    expect(results.map((res) => res.status).sort()).toEqual([201, 409]);
    expect(saved()).toHaveLength(1);
  });

  it("내용과 사진은 두 회원과 관리자만 볼 수 있다", async () => {
    const [item] = await order([await mine()]);
    const id = await judgeable(item!);
    const [url] = (await get(`/api/disputes/${id}`)).body.imageUrls;
    for (const who of [buyerCookie, sellerCookie, admin]) expect((await get(url, who)).status).toBe(200);
    expect((await get(url, other)).status).toBe(404);
    expect((await request(app).get(url)).status).toBe(401);
    expect((await get(`/api/disputes/${id}`, other)).status).toBe(404);
    expect((await request(app).get(`/api/disputes/${id}`)).status).toBe(401);
    for (const path of ["", `/${id}`]) expect((await get(`/api/admin/disputes${path}`)).status).toBe(403);
    expect((await judge(id, "refund", buyerCookie)).status).toBe(403);
  });
});

describe("분쟁 소명 (FR-MK-09)", () => {
  it("판매 회원이 한 번 소명하면 판정 대기가 된다", async () => {
    const [item] = await order([await mine()]);
    const { id } = (await open(item!)).body;
    expect((await reply(id, " ")).status).toBe(400);
    expect((await reply(id, "가".repeat(501))).status).toBe(400);
    expect((await reply(id, "제가 답합니다.", [], buyerCookie)).status).toBe(404);
    expect((await reply(id, "사진에 적어 두었습니다.", [jpg, jpg])).status).toBe(204);
    expect((await reply(id, "한 번 더", [jpg])).body.code).toBe("REPLY_CLOSED");
    expect(saved()).toHaveLength(3);

    const view = (await get(`/api/disputes/${id}`, sellerCookie)).body;
    expect(view).toMatchObject({ status: "JUDGE_WAIT", reply: "사진에 적어 두었습니다.", canReply: false });
    expect((await get(view.replyImageUrls[0], buyerCookie)).status).toBe(200);
  });

  it("3일이 지나면 소명 없이 판정 대기가 된다", async () => {
    const [a, b] = await order([await mine(), await mine()]);
    const late = (await open(a!)).body.id;
    const early = (await open(b!)).body.id;
    await ago("disputes", "reply_deadline", late, 0, 1);
    await ago("disputes", "reply_deadline", early, 0, -1);
    expect((await reply(late)).body.code).toBe("REPLY_CLOSED");
    await expireReplies();
    expect((await disputeOf(late)).status).toBe("JUDGE_WAIT");
    expect((await disputeOf(early)).status).toBe("REPLY_WAIT");
    const { disputes, total } = (await get("/api/admin/disputes", admin)).body;
    expect(total).toBe(2);
    expect(disputes).toMatchObject([
      { id: late, status: "JUDGE_WAIT", replied: false },
      { id: early, status: "REPLY_WAIT", replied: false },
    ]);
  });
});

describe("분쟁 처리 (FR-MK-10)", () => {
  it("소명을 기다리는 동안에는 판정할 수 없다", async () => {
    const [item] = await order([await mine()]);
    const { id } = (await open(item!)).body;
    for (const action of ["refund", "settle"] as const) expect((await judge(id, action)).status).toBe(409);
    expect((await disputeOf(id)).status).toBe("REPLY_WAIT");
  });

  it("정산으로 판정하면 거래 완료로 바꾸고 정산을 만든다", async () => {
    const [item] = await order([await mine(7500)], { point: 1000 });
    const id = await judgeable(item!);
    const results = await Promise.all([judge(id, "settle"), judge(id, "settle")]);
    expect(results.map((res) => res.status).sort()).toEqual([204, 409]);
    expect(await itemOf(item!)).toMatchObject({ status: "CONFIRMED", refundAmount: null });
    expect(await disputeOf(id)).toMatchObject({ status: "CLOSED_SETTLE", closed_at: expect.any(Date) });
    expect(await settlements()).toEqual([{ itemId: item, shippingFee: 2500, amount: 9250, status: "SCHEDULED" }]);
    expect(refund).not.toHaveBeenCalled();
    expect(await notices(buyer)).toEqual(["분쟁 처리 결과"]);
    expect(await notices(seller)).toEqual(["분쟁 신고", "분쟁 처리 결과"]);
  });

  it("환불로 판정하면 상품이 돌아온 뒤에 배송비까지 환불하고 거래를 취소한다", async () => {
    const [item] = await order([await mine(7500)], { point: 1000 });
    const points = await balance();
    const id = await judgeable(item!);
    expect((await get(`/api/admin/disputes/${id}`, admin)).body.estimate).toEqual({ refundAmount: 9000, refundPoint: 1000 });
    expect((await sendBack(id)).body.code).toBe("RETURN_CLOSED");
    expect((await judge(id, "refund")).status).toBe(204);
    const view = (await get(`/api/disputes/${id}`)).body;
    expect(view).toMatchObject({ status: "RETURN_WAIT", canSendBack: true });
    expect((Date.parse(view.returnDeadline) - Date.now()) / 86_400_000).toBeCloseTo(7, 2);
    expect(refund).not.toHaveBeenCalled();

    expect((await sendBack(id, "999988887777", sellerCookie)).status).toBe(404);
    expect((await sendBack(id, "123")).status).toBe(400);
    expect((await sendBack(id, "9999-8888-7777")).status).toBe(204);
    expect((await sendBack(id)).body.code).toBe("RETURN_CLOSED");
    expect(await disputeOf(id)).toMatchObject({ return_carrier: "CJ대한통운", return_tracking_no: "999988887777" });

    track.mockResolvedValueOnce("SHIPPING");
    await refundReturnedDisputes();
    expect((await itemOf(item!)).status).toBe("DISPUTED");
    track.mockResolvedValue("DELIVERED");
    await refundReturnedDisputes();
    await refundReturnedDisputes();
    expect(track).toHaveBeenLastCalledWith({ carrier: "CJ대한통운", trackingNo: "999988887777" });
    expect(await itemOf(item!)).toEqual({ status: "REFUNDED", refundAmount: 9000, refundPoint: 1000 });
    expect(await disputeOf(id)).toMatchObject({ status: "CLOSED_REFUND", closed_at: expect.any(Date) });
    expect(refund).toHaveBeenCalledOnce();
    expect(refund).toHaveBeenCalledWith(expect.objectContaining({ amount: 9000, requestId: `dispute-${id}` }));
    expect(await balance()).toBe(points + 1000);
    expect(await settlements()).toEqual([]);
    // 상품은 판매 회원에게 돌아갔으므로 자동으로 다시 팔지 않는다.
    expect((await one("SELECT status FROM products")).status).toBe("SOLD");
    expect((await get("/api/sales", sellerCookie)).body.sales[0].status).toBe("CANCELED");
    expect(await notices(buyer)).toEqual(["분쟁 환불 결정", "분쟁 처리 결과"]);
    expect(await notices(seller)).toEqual(["분쟁 신고", "분쟁 환불 결정", "분쟁 상품 반송", "분쟁 처리 결과"]);
    // 환불 금액은 구매 회원에게만 보여준다.
    expect((await get(`/api/disputes/${id}`)).body).toMatchObject({ refundAmount: 9000, refundPoint: 1000 });
    expect((await get(`/api/disputes/${id}`, sellerCookie)).body).toMatchObject({ refundAmount: null, refundPoint: null });
  });

  it("처음 받은 택배의 송장번호로는 반송할 수 없다", async () => {
    const [item] = await order([await mine()]);
    const id = await judgeable(item!);
    await judge(id, "refund");
    const res = await post(`/api/disputes/${id}/return-shipment`, buyerCookie, { carrier: "한진택배", trackingNo: "111122223333" });
    expect([res.status, res.body.code]).toEqual([400, "SAME_TRACKING"]);
  });

  it("미수령은 반송 없이 바로 환불한다", async () => {
    const [item] = await order([await mine(7500)], { delivery: "SHIPPING" });
    await ago("deliveries", "shipped_at", await deliveryId(item!), 15 * DAY);
    const { id } = (await open(item!, { reason: "NOT_RECEIVED", images: [] })).body;
    await reply(id);
    const results = await Promise.all([judge(id, "refund"), judge(id, "refund")]);
    expect(results.map((res) => res.status).sort()).toEqual([204, 409]);
    expect(await itemOf(item!)).toEqual({ status: "REFUNDED", refundAmount: 10000, refundPoint: 0 });
    expect(refund).toHaveBeenCalledOnce();
  });

  it("환불하지 못하면 판정하기 전으로 되돌리고, 다시 판정할 수 있다", async () => {
    const [item] = await order([await mine(7500)]);
    const id = await judgeable(item!, "NOT_RECEIVED");
    refund.mockRejectedValueOnce(new Error("연결 실패"));
    expect((await judge(id, "refund")).status).toBe(500);
    expect(await disputeOf(id)).toMatchObject({ status: "JUDGE_WAIT", closed_at: null });
    expect(await itemOf(item!)).toEqual({ status: "DISPUTED", refundAmount: null, refundPoint: null });
    expect((await one("SELECT shipping_fee AS fee FROM deliveries")).fee).toBe(2500);
    expect(await notices(buyer)).toEqual([]);
    expect((await judge(id, "refund")).status).toBe(204);
    expect((await itemOf(item!)).refundAmount).toBe(10000);
  });

  it("반송 확인 중 하나가 실패해도 나머지는 환불하고, 실패한 것은 다음에 다시 한다", async () => {
    const ids: number[] = [];
    for (let i = 0; i < 2; i++) {
      const [item] = await order([await mine()]);
      const id = await judgeable(item!);
      await judge(id, "refund");
      await sendBack(id, `99998888777${i}`);
      ids.push(id);
    }
    track.mockResolvedValue("DELIVERED");
    refund.mockRejectedValueOnce(new Error("연결 실패"));
    await refundReturnedDisputes();
    const statuses = async () => Promise.all(ids.map(async (id) => (await disputeOf(id)).status));
    expect(await statuses()).toEqual(["RETURN_WAIT", "CLOSED_REFUND"]);
    await refundReturnedDisputes();
    expect(await statuses()).toEqual(["CLOSED_REFUND", "CLOSED_REFUND"]);
  });

  it("한 배송의 상품이 모두 환불될 때만 배송비를 돌려준다", async () => {
    const [a, b] = await order([await mine(6000), await mine(9000)]);
    for (const item of [a!, b!]) await judge(await judgeable(item, "NOT_RECEIVED"), "refund");
    expect((await itemOf(a!)).refundAmount).toBe(6000);
    expect((await itemOf(b!)).refundAmount).toBe(11500);
  });

  it("하나를 환불하고 남은 상품이 거래 완료되면 배송비는 판매 회원에게 정산한다", async () => {
    const [a, b] = await order([await mine(6000), await mine(9000)]);
    await judge(await judgeable(a!, "NOT_RECEIVED"), "refund");
    await post(`/api/order-items/${b}/confirm`);
    expect((await itemOf(a!)).refundAmount).toBe(6000);
    expect(await settlements()).toEqual([{ itemId: b, shippingFee: 2500, amount: 10600, status: "SCHEDULED" }]);
  });

  it("7일 안에 돌려보내지 않으면 정산으로 끝낸다. 송장을 입력했으면 기다린다", async () => {
    const ids: number[] = [];
    for (const minutes of [1, -1, 1]) {
      const [item] = await order([await mine(7500)]);
      const id = await judgeable(item!);
      await judge(id, "refund");
      if (ids.length === 2) await sendBack(id);
      await ago("disputes", "return_deadline", id, 0, minutes);
      ids.push(id);
    }
    expect((await sendBack(ids[0]!)).body.code).toBe("RETURN_CLOSED");
    await settleExpiredReturns();
    await settleExpiredReturns();
    expect((await Promise.all(ids.map(disputeOf))).map((row) => row.status)).toEqual([
      "CLOSED_SETTLE", "RETURN_WAIT", "RETURN_WAIT",
    ]);
    expect(await settlements()).toMatchObject([{ amount: 9250 }]);
    expect(refund).not.toHaveBeenCalled();
    expect((await notices(buyer)).filter((title) => title === "분쟁 처리 결과")).toHaveLength(1);
  });
});

describe("분쟁 판매 회원의 판매 제한 (FR-MK-06)", () => {
  it("환불이 결정된 분쟁에서만 30일 동안 제한하고, 두 번 제한하지 않는다", async () => {
    const [a, b] = await order([await mine(), await mine()]);
    const settled = await judgeable(a!);
    expect((await judge(settled, "restrict-seller")).body.code).toBe("NOT_SELLER_FAULT");
    await judge(settled, "settle");
    expect((await judge(settled, "restrict-seller")).body.code).toBe("NOT_SELLER_FAULT");

    const refunded = await judgeable(b!);
    await judge(refunded, "refund");
    expect((await get(`/api/admin/disputes/${refunded}`, admin)).body.restrictedUntil).toBeNull();
    expect((await judge(refunded, "restrict-seller")).status).toBe(204);
    expect((await judge(refunded, "restrict-seller")).body.code).toBe("ALREADY_RESTRICTED");
    const until = (await get(`/api/admin/disputes/${refunded}`, admin)).body.restrictedUntil;
    expect((Date.parse(until) - Date.now()) / 86_400_000).toBeCloseTo(30, 2);
    expect((await get("/api/member-products/seller-status", sellerCookie)).body.restrictedUntil).toBe(until);
    expect(await notices(seller)).toContain("판매 제한");
  });
});
