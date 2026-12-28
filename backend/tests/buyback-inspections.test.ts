import bcrypt from "bcrypt";
import type { RowDataPacket } from "mysql2";
import request from "supertest";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.ts";
import { pool, withTransaction } from "../src/db.ts";
import * as payout from "../src/external/settlement.ts";
import { formatDate, koreanDate, koreanTomorrow } from "../src/format-date.ts";
import { expireBuybackReplies, judge } from "../src/modules/buybacks/buyback-inspections.service.ts";
import { calculatePayout, calculateReturnFee } from "../src/modules/buybacks/buyback-payout.ts";
import { sendDueSettlements } from "../src/modules/settlements/settlements.service.ts";
import { insertUser } from "../src/modules/users/users.repository.ts";
import { addBook, insert, resetDb } from "./book-fixtures.ts";

vi.mock("../src/external/settlement.ts", async (original) => {
  const real = await original<typeof payout>();
  return { ...real, sendPayout: vi.fn(real.sendPayout) };
});

const password = "Test1234!";
const passwordHash = await bcrypt.hash(password, 4);
const send = vi.mocked(payout.sendPayout);
const gradePrices = { BEST: 9000, GOOD: 6000, FAIR: 2000 };
const DAY = 24 * 60 * 60 * 1000;

type Grade = "BEST" | "GOOD" | "FAIR";
let count = 0;
let me: number;
let cookie: string;
let admin: string;
let book: number;

const rows = async (sql: string, values: unknown[] = []) => (await pool.query<RowDataPacket[]>(sql, values))[0];
const get = (path: string, who = cookie) => request(app).get(path).set("Cookie", who);
const post = (path: string, body: object = {}, who = cookie) => request(app).post(path).set("Cookie", who).send(body);
const manage = (id: number, action: string, body: object = {}, who = admin) => post(`/api/admin/buyback-requests/${id}/${action}`, body, who);
const detail = async (id: number) => (await get(`/api/buyback-requests/${id}`)).body;
const itemIds = async (id: number): Promise<number[]> =>
  (await rows("SELECT id FROM buyback_items WHERE request_id = ? ORDER BY id", [id])).map((row) => row.id);
const balance = async () => (await rows("SELECT point_balance AS n FROM users WHERE id = ?", [me]))[0]!.n;
const notices = () => rows("SELECT type, title, content, link_path AS linkPath FROM notifications WHERE user_id = ? ORDER BY id", [me]);

async function join(role: "USER" | "ADMIN" = "USER"): Promise<[number, string]> {
  const n = ++count;
  const email = `inspect${n}@example.com`;
  const id = await withTransaction((conn) =>
    insertUser(conn, {
      email, passwordHash, name: "김회원", nickname: `검수${n}`, phone: `0106${String(n).padStart(7, "0")}`,
      birthDate: "2000-01-02", role, pointBalance: 0,
    }),
  );
  const res = await request(app).post("/api/auth/login").send({ email, password });
  return [id, res.headers["set-cookie"]![0]!.split(";")[0]!];
}

// 신청 등급마다 책 한 권씩 담은 매입 신청
async function apply(requested: Grade[], { status = "INSPECTING", method = "POINT", prices = gradePrices as object } = {}): Promise<number> {
  const id = await insert("buyback_requests", {
    request_no: `B${++count}`, user_id: me, payout_method: method, status, pickup_no: "123", pickup_address: "(04524) 서울 중구",
  });
  for (const grade of requested) {
    await insert("buyback_items", {
      request_id: id, book_id: book, requested_grade: grade, expected_price: gradePrices[grade], grade_prices: JSON.stringify(prices),
    });
  }
  return id;
}
async function inspect(id: number, grades: string[]) {
  const ids = await itemIds(id);
  return manage(id, "inspection", { items: grades.map((grade, index) => ({ id: ids[index], grade })) });
}
async function answer(id: number, accepts: Record<number, boolean>, who = cookie) {
  const ids = await itemIds(id);
  const items = Object.entries(accepts).map(([index, accept]) => ({ id: ids[Number(index)], accept }));
  return post(`/api/buyback-requests/${id}/reply`, { items }, who);
}

beforeEach(async () => {
  await resetDb();
  [me, cookie] = await join();
  [, admin] = await join("ADMIN");
  await pool.query("UPDATE users SET bank_name = '국민은행', account_number = '12345678901234', account_holder = '김회원' WHERE id = ?", [me]);
  book = await addBook("느린 산책");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.mocked(console.error).mockRestore();
  send.mockClear();
});
afterAll(() => pool.end());

describe("매입 금액 계산 (FR-BB-07, FR-BB-08)", () => {
  it.each([
    // 매입 금액, 반송 여부, 반송 배송비, 계좌 입금, 적립금
    [10000, false, 0, 10000, 11000],
    [10000, true, 2500, 7500, 8250],
    [2499, true, 2499, 0, 0],
    [2500, true, 2500, 0, 0],
    [2501, true, 2500, 1, 1],
    [2509, true, 2500, 9, 9], // 9.9원
    [2510, true, 2500, 10, 11],
    [9999, false, 0, 9999, 10998], // 10,998.9원
    [0, true, 0, 0, 0],
  ])("매입 금액 %i원, 반송 %s: 배송비 %i원, 입금 %i원, 적립금 %i원", (amount, hasReturn, fee, cash, point) => {
    expect(calculateReturnFee(amount, hasReturn)).toBe(fee);
    expect(calculatePayout("CASH", amount, fee)).toBe(cash);
    expect(calculatePayout("POINT", amount, fee)).toBe(point);
  });
});

describe("등급 판정 (FR-BB-06)", () => {
  const item = (requestedGrade: Grade, prices: object = gradePrices) => ({
    id: 1, requestedGrade, expectedPrice: gradePrices[requestedGrade], gradePrices: { ...gradePrices, ...prices },
  });

  it.each([
    ["GOOD", "BEST", 6000, "ACCEPTED"],
    ["GOOD", "GOOD", 6000, "ACCEPTED"],
    ["GOOD", "FAIR", 2000, "PENDING"],
    ["BEST", "FAIR", 2000, "PENDING"],
    ["FAIR", "REJECT", null, "RETURNED"],
  ] as const)("%s로 신청하고 %s로 판정하면 %s원, %s", (requested, judged, finalPrice, decision) => {
    expect(judge(item(requested), judged)).toEqual({ id: 1, judgedGrade: judged, finalPrice, decision });
  });

  it("신청할 때 사들이지 않던 등급으로 낮아지면 반송한다", () => {
    expect(judge(item("BEST", { FAIR: null }), "FAIR")).toMatchObject({ finalPrice: null, decision: "RETURNED" });
  });
});

describe("검수 (FR-BB-06)", () => {
  it("수거 완료된 신청만 검수를 시작한다", async () => {
    const id = await apply(["BEST"], { status: "PICKED_UP" });
    expect((await inspect(id, ["BEST"])).body.code).toBe("BUYBACK_CHANGED");
    expect((await manage(id, "start-inspection")).status).toBe(204);
    expect((await detail(id)).status).toBe("INSPECTING");
    expect((await manage(id, "start-inspection")).body.code).toBe("BUYBACK_CHANGED");
    expect((await manage(999999, "start-inspection")).status).toBe(404);
  });

  it("모두 신청 등급 이상이면 신청할 때의 매입가로 확정하고 적립금을 바로 준다", async () => {
    await insert("buyback_prices", { book_id: book, grade: "BEST", price: 100 });
    const id = await apply(["BEST", "GOOD"]);
    expect((await inspect(id, ["BEST", "BEST"])).status).toBe(204);
    expect(await detail(id)).toMatchObject({
      status: "COMPLETED", finalAmount: 15000, returnFee: 0, payoutAmount: 16500, payout: null,
      items: [{ judgedGrade: "BEST", finalPrice: 9000, decision: "ACCEPTED" }, { judgedGrade: "BEST", finalPrice: 6000, decision: "ACCEPTED" }],
    });
    expect(await balance()).toBe(16500);
    expect(await rows("SELECT amount, reason, order_id, buyback_request_id FROM point_histories WHERE user_id = ?", [me])).toEqual([
      { amount: 16500, reason: "BUYBACK", order_id: null, buyback_request_id: id },
    ]);
    expect(await notices()).toMatchObject([{ type: "BUYBACK", title: "매입 확정", linkPath: `/my-page/buybacks/${id}` }]);
  });

  it("낮아졌거나 매입 불가인 책이 있으면 회원 확인 대기로 바꾸고 알린다", async () => {
    const id = await apply(["BEST", "BEST", "GOOD"]);
    expect((await inspect(id, ["BEST", "FAIR", "REJECT"])).status).toBe(204);
    const found = await detail(id);
    expect(found).toMatchObject({
      status: "REPLY_WAIT", finalAmount: null, payoutAmount: null, canReply: true,
      items: [
        { finalPrice: 9000, decision: "ACCEPTED" },
        { judgedGrade: "FAIR", finalPrice: 2000, decision: "PENDING" },
        { judgedGrade: "REJECT", finalPrice: null, decision: "RETURNED" },
      ],
    });
    const left = Date.parse(found.replyDeadline) - Date.now();
    expect(Math.abs(left - 3 * DAY)).toBeLessThan(10_000);
    const [notice] = await notices();
    expect(notice!.content).toContain("매입가 합계가 24,000원에서 11,000원으로 바뀌었습니다.");
    expect(notice!.content).toContain(formatDate(new Date(found.replyDeadline)));
    expect(await balance()).toBe(0);
  });

  it("모든 책의 등급을 한 번에 판정해야 한다", async () => {
    const id = await apply(["BEST", "GOOD"]);
    const other = await apply(["BEST"]);
    const [first] = await itemIds(id);
    const [others] = await itemIds(other);
    expect((await inspect(id, ["BEST"])).body.code).toBe("ITEMS_MISMATCH");
    expect((await manage(id, "inspection", { items: [{ id: first, grade: "BEST" }, { id: first, grade: "BEST" }] })).body.code).toBe("ITEMS_MISMATCH");
    expect((await manage(id, "inspection", { items: [{ id: first, grade: "BEST" }, { id: others, grade: "BEST" }] })).body.code).toBe("ITEMS_MISMATCH");
    expect((await inspect(id, ["BEST", "NONE"])).body.code).toBe("INVALID_INPUT");
    expect((await detail(id)).status).toBe("INSPECTING");
  });

  it("동시에 두 번 판정해도 한 번만 정산한다", async () => {
    const id = await apply(["BEST"]);
    const results = await Promise.all([inspect(id, ["BEST"]), inspect(id, ["BEST"])]);
    expect(results.map((res) => res.status).sort()).toEqual([204, 409]);
    expect(await balance()).toBe(9900);
  });

  it("관리자는 검수할 신청을 오래된 것부터 먼저 본다", async () => {
    const done = await apply(["BEST"], { status: "COMPLETED" });
    const waiting = await apply(["BEST"], { status: "PICKUP_WAIT" });
    const picked = await apply(["BEST", "GOOD"], { status: "PICKED_UP" });
    const inspecting = await apply(["BEST"]);
    const { body } = await get("/api/admin/buyback-requests", admin);
    expect(body.requests.map((row: { id: number }) => row.id)).toEqual([picked, inspecting, waiting, done]);
    expect(body).toMatchObject({ total: 4, page: 1, pageSize: 20 });
    expect(body.requests[0]).toMatchObject({ firstTitle: "느린 산책", itemCount: 2, expectedAmount: 15000, nickname: expect.any(String) });
    const one = (await get(`/api/admin/buyback-requests/${picked}`, admin)).body;
    expect(one).toMatchObject({ id: picked, name: "김회원", pickupAddress: "(04524) 서울 중구", items: [{}, {}] });
    expect(one).not.toHaveProperty("userId");
    expect((await get("/api/admin/buyback-requests", cookie)).status).toBe(403);
    expect((await manage(picked, "start-inspection", {}, cookie)).status).toBe(403);
  });
});

describe("변경 매입가 확인 (FR-BB-07)", () => {
  // 9,000원은 그대로, 6,000원짜리 두 권은 2,000원으로 낮아진 신청
  const lowered = async (options = {}) => {
    const id = await apply(["BEST", "GOOD", "GOOD"], options);
    await inspect(id, ["BEST", "FAIR", "FAIR"]);
    return id;
  };

  it("책마다 동의하거나 반송하고, 배송비는 한 번만 뺀다", async () => {
    const id = await lowered();
    expect((await answer(id, { 1: true, 2: false })).status).toBe(204);
    expect(await detail(id)).toMatchObject({
      status: "COMPLETED", finalAmount: 11000, returnFee: 2500, payoutAmount: 9350,
      items: [{ decision: "ACCEPTED" }, { decision: "ACCEPTED" }, { decision: "RETURNED" }],
    });
    expect(await balance()).toBe(9350);
  });

  it("모두 동의하면 배송비를 빼지 않고, 여러 권을 반송해도 한 번만 뺀다", async () => {
    const all = await lowered();
    await answer(all, { 1: true, 2: true });
    expect(await detail(all)).toMatchObject({ finalAmount: 13000, returnFee: 0, payoutAmount: 14300 });
    const none = await lowered();
    await answer(none, { 1: false, 2: false });
    expect(await detail(none)).toMatchObject({ finalAmount: 9000, returnFee: 2500, payoutAmount: 7150 });
  });

  it("매입 금액이 배송비보다 적으면 0원까지만 뺀다", async () => {
    for (const method of ["POINT", "CASH"]) {
      const id = await apply(["GOOD", "GOOD"], { method });
      await inspect(id, ["FAIR", "REJECT"]);
      expect((await answer(id, { 0: true })).status).toBe(204);
      expect(await detail(id)).toMatchObject({ status: "COMPLETED", finalAmount: 2000, returnFee: 2000, payoutAmount: 0, payout: null });
    }
    expect(await balance()).toBe(0);
    expect(await rows("SELECT id FROM point_histories WHERE user_id = ?", [me])).toEqual([]);
  });

  it("모두 반송되면 반송 상태가 되고 배송비를 청구하지 않는다", async () => {
    const id = await apply(["GOOD", "GOOD"]);
    await inspect(id, ["FAIR", "REJECT"]);
    await answer(id, { 0: false });
    expect(await detail(id)).toMatchObject({ status: "RETURNED", finalAmount: 0, returnFee: 0, payoutAmount: 0 });

    const rejected = await apply(["GOOD"]);
    await inspect(rejected, ["REJECT"]);
    expect((await detail(rejected)).status).toBe("REPLY_WAIT");
    expect((await answer(rejected, {})).status).toBe(204);
    expect((await detail(rejected)).status).toBe("RETURNED");
  });

  it("고를 책을 빠뜨리거나 다른 책을 보내면 거절한다", async () => {
    const id = await lowered();
    const wrong: Record<number, boolean>[] = [{}, { 1: true }, { 0: true, 1: true }, { 0: true, 1: true, 2: true }];
    for (const accepts of wrong) {
      expect((await answer(id, accepts)).body.code).toBe("ITEMS_MISMATCH");
    }
    expect((await post(`/api/buyback-requests/${id}/reply`, { items: [{ id: 1, accept: "yes" }] })).body.code).toBe("INVALID_INPUT");
    const [, other] = await join();
    expect((await answer(id, { 1: true, 2: true }, other)).status).toBe(404);
    expect((await detail(id)).status).toBe("REPLY_WAIT");
  });

  it("동시에 두 번 답해도 한 번만 처리하고, 다시 답할 수 없다", async () => {
    const id = await lowered();
    const results = await Promise.all([answer(id, { 1: true, 2: true }), answer(id, { 1: false, 2: false })]);
    expect(results.map((res) => res.status).sort()).toEqual([204, 409]);
    expect(await balance()).toBe((await detail(id)).payoutAmount);
    expect((await answer(id, { 1: true, 2: true })).body.code).toBe("BUYBACK_CHANGED");
  });

  it("3일이 지나면 답할 수 없고 반송을 고른 것으로 처리한다", async () => {
    const [late, waiting] = [await lowered(), await lowered()];
    await pool.query("UPDATE buyback_requests SET reply_deadline = NOW() - INTERVAL 1 SECOND WHERE id = ?", [late]);
    expect((await detail(late)).canReply).toBe(false);
    expect((await answer(late, { 1: true, 2: true })).body.code).toBe("REPLY_EXPIRED");
    await expireBuybackReplies();
    await expireBuybackReplies();
    expect(await detail(late)).toMatchObject({
      status: "COMPLETED", finalAmount: 9000, returnFee: 2500, items: [{ decision: "ACCEPTED" }, { decision: "RETURNED" }, { decision: "RETURNED" }],
    });
    expect((await detail(waiting)).status).toBe("REPLY_WAIT");
    expect(await balance()).toBe(7150);
    expect((await notices()).at(-1)).toMatchObject({ title: "매입가 응답 기한 만료", linkPath: `/my-page/buybacks/${late}` });
  });
});

describe("계좌 입금 (FR-BB-08)", () => {
  const makeDue = () => pool.query("UPDATE settlements SET scheduled_date = ? WHERE status <> 'DONE'", [koreanDate(new Date())]);

  it("확정 다음 날 입금하고 정산 완료로 바꾼다", async () => {
    const id = await apply(["BEST"], { method: "CASH" });
    await inspect(id, ["BEST"]);
    expect(await detail(id)).toMatchObject({
      status: "CONFIRMED", payoutAmount: 9000, payout: { status: "SCHEDULED", date: koreanTomorrow() },
    });
    await sendDueSettlements();
    expect(send).not.toHaveBeenCalled();

    await makeDue();
    await sendDueSettlements();
    await sendDueSettlements();
    expect(send).toHaveBeenCalledOnce();
    expect(send.mock.calls[0]![0]).toMatchObject({ amount: 9000, accountNumber: "12345678901234" });
    expect(await detail(id)).toMatchObject({ status: "COMPLETED", payout: { status: "DONE" } });
    expect(await balance()).toBe(0);
    expect((await notices()).at(-1)).toEqual({
      type: "SETTLEMENT", title: "정산 완료", content: "매입 대금 9,000원을 정산 계좌로 보냈습니다.", linkPath: `/my-page/buybacks/${id}`,
    });
    // 회원 중고 정산 내역에는 섞이지 않는다.
    expect((await get("/api/settlements?status=DONE")).body.settlements).toEqual([]);
  });

  it("입금하지 못하면 보류하고 매입 확정으로 남긴다", async () => {
    const id = await apply(["BEST"], { method: "CASH" });
    await inspect(id, ["BEST"]);
    await makeDue();
    send.mockRejectedValueOnce(new Error("연결 실패"));
    await sendDueSettlements();
    expect(await detail(id)).toMatchObject({ status: "CONFIRMED", payout: { status: "HOLD", date: koreanTomorrow() } });
    await makeDue();
    await sendDueSettlements();
    expect((await detail(id)).status).toBe("COMPLETED");
  });
});
