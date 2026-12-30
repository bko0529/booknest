import bcrypt from "bcrypt";
import type { RowDataPacket } from "mysql2";
import request from "supertest";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.ts";
import { pool, withTransaction } from "../src/db.ts";
import * as payout from "../src/external/settlement.ts";
import { koreanDate, koreanTomorrow } from "../src/format-date.ts";
import { confirmDeliveredItems } from "../src/modules/orders/order-confirm.service.ts";
import { calculateSettlement, sendDueSettlements } from "../src/modules/settlements/settlements.service.ts";
import { insertUser } from "../src/modules/users/users.repository.ts";
import { addBook, addMemberBook, addNew, insert, resetDb } from "./book-fixtures.ts";

vi.mock("../src/external/settlement.ts", async (original) => {
  const real = await original<typeof payout>();
  return { ...real, sendPayout: vi.fn(real.sendPayout) };
});

const password = "Test1234!";
const passwordHash = await bcrypt.hash(password, 4);
const send = vi.mocked(payout.sendPayout);
let count = 0;
let buyer: number;
let buyerCookie: string;
let seller: number;
let sellerCookie: string;
let addressId: number;
let book: number;

const rows = async (sql: string, values: unknown[] = []) => (await pool.query<RowDataPacket[]>(sql, values))[0];
const get = (path: string, who = sellerCookie) => request(app).get(path).set("Cookie", who);
const post = (path: string, body: object = {}) => request(app).post(path).set("Cookie", buyerCookie).send(body);
const confirm = (itemId: number) => post(`/api/order-items/${itemId}/confirm`);
const settlements = () =>
  rows(
    `SELECT user_id, order_item_id, fee, shipping_fee, amount, status, settled_at,
            DATE_FORMAT(scheduled_date, '%Y-%m-%d') AS date FROM settlements ORDER BY id`,
  );
const list = async (status = "", who = sellerCookie) => (await get(`/api/settlements?status=${status}`, who)).body;
const makeDue = () => pool.query("UPDATE settlements SET scheduled_date = ? WHERE status <> 'DONE'", [koreanDate(new Date())]);
const setAccount = (accountNumber: string) =>
  pool.query("UPDATE users SET bank_name = '국민은행', account_number = ?, account_holder = '김회원' WHERE id = ?", [
    accountNumber, seller,
  ]);
const notices = () =>
  rows("SELECT title, content, link_path AS linkPath FROM notifications WHERE user_id = ? AND type = 'SETTLEMENT' ORDER BY id", [seller]);

async function addMember(): Promise<[number, string]> {
  const n = ++count;
  const email = `settle${n}@example.com`;
  const id = await withTransaction((conn) =>
    insertUser(conn, {
      email, passwordHash, name: "김회원", nickname: `정산${n}`, phone: `0108${String(n).padStart(7, "0")}`,
      birthDate: "2000-01-02", role: "USER", pointBalance: 30000,
    }),
  );
  const res = await request(app).post("/api/auth/login").send({ email, password });
  return [id, res.headers["set-cookie"]![0]!.split(";")[0]!];
}

const mine = (price: number, shipping_fee = 2500) => addMemberBook(book, { seller_id: seller, price, shipping_fee });

// 결제하고 배송까지 끝난 주문을 만든다. 상품 순서대로 주문 상품 번호를 돌려준다.
async function order(productIds: number[], { point = 0, delivery = "DELIVERED" } = {}): Promise<number[]> {
  const items = productIds.map((productId) => ({ productId, quantity: 1 }));
  const { body } = await post("/api/orders", { items, addressId, recipient: "이수령", phone: "0212345678", point });
  const paid = await post(`/api/orders/${body.id}/pay`, { paymentKey: `mock-card-${body.orderNo}` });
  expect(paid.body.status).toBe("PAID");
  await pool.query("UPDATE deliveries SET status = ?, delivered_at = IF(? = 'DELIVERED', NOW(), NULL) WHERE order_id = ?", [
    delivery, delivery, body.id,
  ]);
  const ordered = await rows("SELECT id, product_id FROM order_items WHERE order_id = ?", [body.id]);
  return productIds.map((id) => ordered.find((row) => row.product_id === id)!.id);
}

beforeEach(async () => {
  await resetDb();
  [buyer, buyerCookie] = await addMember();
  [seller, sellerCookie] = await addMember();
  await setAccount("12345678901234");
  addressId = await insert("addresses", {
    user_id: buyer, recipient: "김수령", phone: "01012345678", zipcode: "00101", address: "달빛로 1", address_detail: "101호",
  });
  book = await addBook("달빛 서점");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.mocked(console.error).mockRestore();
  send.mockClear();
});
afterAll(() => pool.end());

describe("정산 금액 계산 (FR-MK-07)", () => {
  it.each([
    // 기술 정의서의 예
    [7500, 2500, 750, 9250],
    // 수수료의 1원 미만은 버린다
    [9, 0, 0, 9],
    [10, 0, 1, 9],
    [9999, 0, 999, 9000],
    [10000, 0, 1000, 9000],
    [10009, 3000, 1000, 12009],
    [10010, 3000, 1001, 12009],
  ])("%i원에 팔고 배송비가 %i원이면 수수료는 %i원, 보낼 금액은 %i원", (sale, shippingFee, fee, amount) => {
    expect(calculateSettlement(sale, shippingFee)).toEqual({ fee, amount });
  });
});

describe("거래 완료 (FR-MK-07)", () => {
  it("구매확정하면 다음 날 보낼 정산을 만든다. 구매 회원이 쓴 적립금은 빼지 않는다", async () => {
    const [item] = await order([await mine(7500)], { point: 5000 });
    expect(await settlements()).toEqual([]);
    await confirm(item!);
    expect(await settlements()).toEqual([
      {
        user_id: seller, order_item_id: item, fee: 750, shipping_fee: 2500, amount: 9250, status: "SCHEDULED",
        settled_at: null, date: koreanTomorrow(),
      },
    ]);
  });

  it("배송비는 한 배송에서 가장 먼저 거래 완료된 상품에 한 번만 더한다", async () => {
    const [first, second] = await order([await mine(6000), await mine(9000)]);
    await confirm(second!);
    await confirm(first!);
    expect(await settlements()).toMatchObject([
      { order_item_id: second, shipping_fee: 2500, amount: 10600 },
      { order_item_id: first, shipping_fee: 0, amount: 5400 },
    ]);
  });

  it("같은 배송의 두 상품을 동시에 확정해도 배송비를 한 번만 더한다", async () => {
    const items = await order([await mine(6000), await mine(9000)]);
    await Promise.all(items.map(confirm));
    const fees = (await settlements()).map((settlement) => settlement.shipping_fee).sort();
    expect(fees).toEqual([0, 2500]);
  });

  it("다른 배송이면 배송비를 각각 더하고, 묶음 할인을 뺀 금액으로 계산한다", async () => {
    const [one] = await order([await mine(7500)]);
    const [two] = await order([await mine(6000)]);
    await pool.query("UPDATE order_items SET discount_amount = 555 WHERE id = ?", [two]);
    await confirm(one!);
    await confirm(two!);
    expect(await settlements()).toMatchObject([
      { fee: 750, shipping_fee: 2500 },
      { fee: 544, shipping_fee: 2500, amount: 7401 }, // 6,000 - 555 = 5,445원, 수수료 544.5원
    ]);
  });

  it("북네스트 상품은 정산하지 않고, 두 번 확정해도 한 번만 만든다", async () => {
    const [ours, item] = await order([await addNew(book), await mine(7500)]);
    await confirm(ours!);
    await Promise.all([confirm(item!), confirm(item!)]);
    expect((await settlements()).map((settlement) => settlement.order_item_id)).toEqual([item]);
  });

  it("7일이 지나 자동으로 확정돼도 정산하고, 분쟁 중이면 하지 않는다", async () => {
    const [item, disputed] = await order([await mine(7500), await mine(6000)]);
    await pool.query("UPDATE deliveries SET delivered_at = NOW() - INTERVAL 8 DAY");
    await pool.query("UPDATE order_items SET status = 'DISPUTED' WHERE id = ?", [disputed]);
    await confirmDeliveredItems();
    expect((await settlements()).map((settlement) => settlement.order_item_id)).toEqual([item]);
  });
});

describe("정산 송금 (FR-ES-06)", () => {
  const sold = async (price = 7500) => {
    const [item] = await order([await mine(price)]);
    await confirm(item!);
  };

  it("예정일이 되면 등록한 계좌로 한 번만 보내고 알린다", async () => {
    await sold();
    await sendDueSettlements();
    expect(send).not.toHaveBeenCalled();

    await makeDue();
    await sendDueSettlements();
    await sendDueSettlements();
    expect(send).toHaveBeenCalledExactlyOnceWith({
      requestId: expect.stringMatching(/^settlement-\d+$/), bankName: "국민은행", accountNumber: "12345678901234",
      accountHolder: "김회원", amount: 9250,
    });
    expect(await settlements()).toMatchObject([{ status: "DONE", settled_at: expect.any(Date) }]);
    expect(await notices()).toEqual([
      { title: "정산 완료", content: "판매 대금 9,250원을 정산 계좌로 보냈습니다.", linkPath: "/my-shop/settlements?status=DONE" },
    ]);
  });

  it("실패하면 보류하고 다음 날 같은 번호로 다시 보낸다. 보류는 한 번만 알린다", async () => {
    await sold();
    await makeDue();
    await setAccount("12345670000");
    await sendDueSettlements();
    expect(await settlements()).toMatchObject([{ status: "HOLD", date: koreanTomorrow(), settled_at: null }]);
    await sendDueSettlements();
    expect(send).toHaveBeenCalledTimes(1);

    await makeDue();
    await sendDueSettlements();
    expect((await notices()).map((notice) => notice.title)).toEqual(["정산 보류"]);

    await makeDue();
    await setAccount("99998888777766");
    await sendDueSettlements();
    expect(await settlements()).toMatchObject([{ status: "DONE" }]);
    expect(new Set(send.mock.calls.map(([{ requestId }]) => requestId)).size).toBe(1);
    expect(send.mock.lastCall![0].accountNumber).toBe("99998888777766");
    expect((await notices()).map((notice) => notice.title)).toEqual(["정산 보류", "정산 완료"]);
  });

  it("하나가 실패해도 나머지는 보낸다", async () => {
    await sold(6000);
    await sold(7500);
    await makeDue();
    send.mockRejectedValueOnce(new Error("연결 실패"));
    await sendDueSettlements();
    expect((await settlements()).map((settlement) => settlement.status)).toEqual(["HOLD", "DONE"]);
  });
});

describe("판매·정산 내역 조회 (FR-MK-11)", () => {
  it("정산 예정, 완료, 보류로 나누고 분쟁 중인 상품은 보류에 넣는다", async () => {
    const [done, held, scheduled, disputed, waiting] = [
      ...(await order([await mine(5000)])), ...(await order([await mine(6000)])), ...(await order([await mine(7500)])),
      ...(await order([await mine(8000)])), ...(await order([await mine(9000)])),
    ];
    await confirm(done!);
    await makeDue();
    await sendDueSettlements();
    await confirm(held!);
    await makeDue();
    send.mockRejectedValueOnce(new Error("연결 실패"));
    await sendDueSettlements();
    await confirm(scheduled!);
    await pool.query("UPDATE order_items SET status = 'DISPUTED' WHERE id = ?", [disputed]);

    const counts = { SCHEDULED: 1, DONE: 1, HOLD: 2 };
    expect(await list()).toEqual({
      status: "SCHEDULED", counts, total: 1, page: 1, pageSize: 20,
      settlements: [
        {
          id: scheduled, title: "달빛 서점", coverUrl: null, grade: "GOOD", saleAmount: 7500, orderNo: expect.any(String),
          status: "SCHEDULED", fee: 750, shippingFee: 2500, amount: 9250, scheduledDate: koreanTomorrow(),
          confirmedAt: expect.any(String), settledAt: null,
        },
      ],
    });
    expect((await list("DONE")).settlements).toMatchObject([{ id: done, settledAt: expect.any(String) }]);
    expect((await list("HOLD")).settlements).toMatchObject([
      { id: disputed, saleAmount: 8000, amount: null, scheduledDate: null },
      { id: held, amount: 7900, scheduledDate: koreanTomorrow() },
    ]);
    expect((await list("ALL")).status).toBe("SCHEDULED");
    expect(JSON.stringify([await list("DONE"), await list("HOLD")])).not.toContain(`"id":${waiting},`);
  });

  it("판매 내역에 거래 상태와 송장번호를 최근 주문부터 보여준다", async () => {
    const [confirmed] = await order([await mine(5000)]);
    await confirm(confirmed!);
    const [shipping] = await order([await mine(6000)], { delivery: "SHIPPING" });
    await pool.query("UPDATE deliveries SET carrier = '한진택배', tracking_no = '1234567890' WHERE status = 'SHIPPING'");
    const [canceled] = await order([await mine(7000)], { delivery: "READY" });
    await post(`/api/order-items/${canceled}/cancel`);
    await post("/api/orders", {
      items: [{ productId: await mine(8000), quantity: 1 }], addressId, recipient: "이수령", phone: "0212345678", point: 0,
    }); // 결제하지 않은 주문

    const { body } = await get("/api/sales");
    expect(body).toMatchObject({ total: 3, page: 1, pageSize: 20 });
    expect(body.sales).toMatchObject([
      { id: canceled, status: "CANCELED" }, { id: shipping, status: "SHIPPING" }, { id: confirmed, status: "CONFIRMED" },
    ]);
    // 구매 회원의 정보는 돌려주지 않는다.
    expect(body.sales[1]).toEqual({
      id: shipping, title: "달빛 서점", coverUrl: null, grade: "GOOD", saleAmount: 6000, orderNo: expect.any(String),
      orderedAt: expect.any(String), carrier: "한진택배", trackingNo: "1234567890", disputeId: null, status: "SHIPPING",
    });
  });

  it("내 내역만 보여주고 20개씩 나눈다", async () => {
    const [item] = await order([await mine(5000)]);
    await confirm(item!);
    expect((await get("/api/sales", buyerCookie)).body.total).toBe(0);
    expect((await list("", buyerCookie)).counts).toEqual({ SCHEDULED: 0, DONE: 0, HOLD: 0 });
    for (const path of ["/api/sales", "/api/settlements"]) {
      expect((await request(app).get(path)).status).toBe(401);
      const { body } = await get(`${path}?page=2`);
      expect([body.page, (body.sales ?? body.settlements).length]).toEqual([2, 0]);
    }
  });
});
