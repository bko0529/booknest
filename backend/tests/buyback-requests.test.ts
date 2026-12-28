import bcrypt from "bcrypt";
import type { RowDataPacket } from "mysql2";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.ts";
import { pool, withTransaction } from "../src/db.ts";
import * as courier from "../src/external/courier.ts";
import { updatePickups } from "../src/modules/buybacks/buyback-requests.service.ts";
import { insertUser } from "../src/modules/users/users.repository.ts";
import { addBook, addBuybackBook, insert, resetDb } from "./book-fixtures.ts";

vi.mock("../src/external/courier.ts", async (original) => {
  const real = await original<typeof courier>();
  return { ...real, requestPickup: vi.fn(real.requestPickup), trackPickup: vi.fn(real.trackPickup), cancelPickup: vi.fn(real.cancelPickup) };
});

const password = "Test1234!";
const passwordHash = await bcrypt.hash(password, 4);
const pickup = vi.mocked(courier.requestPickup);
const track = vi.mocked(courier.trackPickup);
const cancelPickup = vi.mocked(courier.cancelPickup);
const ISBN = "9788900000077";
const OTHER = "9788900000084";

let count = 0;
let me: number;
let cookie: string;
let addressId: number;
let book: number;

const rows = async (sql: string, values: unknown[] = []) => (await pool.query<RowDataPacket[]>(sql, values))[0];
const get = (path: string, who = cookie) => request(app).get(path).set("Cookie", who);
const post = (path: string, body: object = {}, who = cookie) => request(app).post(path).set("Cookie", who).send(body);
const statusOf = async (id: number) => (await rows("SELECT status FROM buyback_requests WHERE id = ?", [id]))[0]!.status;
const setStatus = (id: number, status: string) => pool.query("UPDATE buyback_requests SET status = ? WHERE id = ?", [status, id]);
const saved = async () => (await rows("SELECT id FROM buyback_requests")).length;

const best = { isbn: ISBN, grade: "BEST", price: 6000 };
const good = { isbn: ISBN, grade: "GOOD", price: 4000 };
const apply = (items: object[] = [best, good], changes: object = {}, who = cookie) =>
  post("/api/buyback-requests", { items, addressId, payoutMethod: "POINT", ...changes }, who);
const applied = async (): Promise<number> => (await apply()).body.id;

async function join(): Promise<[number, string]> {
  const n = ++count;
  const email = `seller${n}@example.com`;
  const id = await withTransaction((conn) =>
    insertUser(conn, {
      email, passwordHash, name: "김회원", nickname: `신청${n}`, phone: `0107${String(n).padStart(7, "0")}`,
      birthDate: "2000-01-02", role: "USER", pointBalance: 0,
    }),
  );
  const res = await request(app).post("/api/auth/login").send({ email, password });
  return [id, res.headers["set-cookie"]![0]!.split(";")[0]!];
}
const addAddress = (userId: number) =>
  insert("addresses", {
    user_id: userId, recipient: "김수거", phone: "01011112222", zipcode: "04524", address: "서울 중구 세종대로 110", address_detail: "3층",
  });
const setPrice = (bookId: number, grade: string, price: number) => insert("buyback_prices", { book_id: bookId, grade, price });

beforeEach(async () => {
  await resetDb();
  vi.clearAllMocks();
  [me, cookie] = await join();
  addressId = await addAddress(me);
  book = await addBook("느린 산책", { isbn: ISBN, list_price: 20000 });
  await setPrice(book, "BEST", 6000);
  await setPrice(book, "GOOD", 4000);
});

afterAll(() => pool.end());

describe("매입 신청 (FR-BB-02, FR-BB-03)", () => {
  it("책마다 한 줄씩 저장하고 수거를 접수한다", async () => {
    const res = await apply([best, good, good]);
    expect(res.status).toBe(201);
    const [row] = await rows("SELECT * FROM buyback_requests");
    expect(row).toMatchObject({
      id: res.body.id, user_id: me, payout_method: "POINT", status: "PICKUP_WAIT", final_amount: null,
      pickup_address: "(04524) 서울 중구 세종대로 110 3층",
    });
    expect(row!.request_no).toMatch(/^\d{8}-[0-9A-F]{10}$/);
    expect(row!.pickup_no).toMatch(/^\d{12}$/);
    expect(await rows("SELECT book_id, requested_grade, expected_price, decision FROM buyback_items ORDER BY id")).toEqual([
      { book_id: book, requested_grade: "BEST", expected_price: 6000, decision: "PENDING" },
      { book_id: book, requested_grade: "GOOD", expected_price: 4000, decision: "PENDING" },
      { book_id: book, requested_grade: "GOOD", expected_price: 4000, decision: "PENDING" },
    ]);
    // 검수에서 등급이 낮아질 때 쓸 신청 당시 매입가
    expect(await rows("SELECT DISTINCT CAST(grade_prices AS CHAR) AS prices FROM buyback_items")).toEqual([
      { prices: '{"BEST": 6000, "FAIR": null, "GOOD": 4000}' },
    ]);
    expect(pickup).toHaveBeenCalledExactlyOnceWith({
      requestId: row!.request_no, name: "김수거", phone: "01011112222", zipcode: "04524", address: "서울 중구 세종대로 110 3층",
    });
  });

  it("합계가 10,000원 이상이어야 한다", async () => {
    const other = await addBook("다른 책", { isbn: OTHER });
    await setPrice(other, "BEST", 9999);
    await setPrice(other, "GOOD", 1);
    const items = [{ isbn: OTHER, grade: "BEST", price: 9999 }, { isbn: OTHER, grade: "GOOD", price: 1 }];
    expect((await apply(items.slice(0, 1))).body.code).toBe("AMOUNT_TOO_LOW");
    expect(pickup).not.toHaveBeenCalled();
    expect((await apply(items)).status).toBe(201);
  });

  it("한 번에 30권까지 신청한다", async () => {
    expect((await apply(Array(30).fill(good))).status).toBe(201);
    expect((await apply(Array(31).fill(good))).body.code).toBe("INVALID_INPUT");
    expect((await apply([])).body.code).toBe("INVALID_INPUT");
    expect(await saved()).toBe(1);
  });

  it("매입하지 않는 도서와 등급은 신청할 수 없다", async () => {
    await addBook("매입가 없는 책", { isbn: OTHER });
    for (const item of [
      { isbn: OTHER, grade: "BEST", price: 6000 },
      { isbn: "9788900000008", grade: "BEST", price: 6000 },
      { isbn: ISBN, grade: "FAIR", price: 6000 },
    ]) {
      expect((await apply([best, good, item])).body.code).toBe("NOT_BUYABLE");
    }
    for (let i = 0; i < 9; i++) await addBuybackBook(book);
    expect((await apply()).status).toBe(201);
    await addBuybackBook(book);
    expect((await apply()).body.code).toBe("NOT_BUYABLE");
    expect(await saved()).toBe(1);
  });

  it("화면에서 본 매입가가 바뀌었으면 신청하지 않고, 접수된 신청의 매입가는 그대로 둔다", async () => {
    const id = await applied();
    await pool.query("UPDATE buyback_prices SET price = 7000 WHERE grade = 'BEST'");
    expect((await apply()).body.code).toBe("PRICE_CHANGED");
    expect((await apply([{ ...best, price: 7000 }, good])).status).toBe(201);
    expect((await get(`/api/buyback-requests/${id}`)).body.items[0].expectedPrice).toBe(6000);
  });

  it("계좌 입금은 정산 계좌가 있어야 한다", async () => {
    expect((await apply(undefined, { payoutMethod: "CASH" })).body.code).toBe("SETTLEMENT_ACCOUNT_REQUIRED");
    await pool.query("UPDATE users SET bank_name = '국민은행', account_number = '123', account_holder = '김회원' WHERE id = ?", [me]);
    expect((await apply(undefined, { payoutMethod: "CASH" })).status).toBe(201);
    expect((await apply(undefined, { payoutMethod: "ETC" })).body.code).toBe("INVALID_INPUT");
  });

  it("내 배송지로만 신청한다", async () => {
    const [other] = await join();
    expect((await apply(undefined, { addressId: await addAddress(other) })).body.code).toBe("ADDRESS_NOT_FOUND");
    expect(pickup).not.toHaveBeenCalled();
  });

  it("수거를 접수하지 못하면 신청하지 않고 접수를 취소한다", async () => {
    pickup.mockRejectedValueOnce(new Error("연결 실패"));
    expect((await apply()).status).toBe(500);
    expect(await saved()).toBe(0);
    expect(cancelPickup).toHaveBeenCalledExactlyOnceWith(pickup.mock.calls[0]![0].requestId);
  });
});

describe("수거 완료 (FR-BB-03)", () => {
  it("가져간 신청만 수거 완료로 바꾼다", async () => {
    const [first, second] = [await applied(), await applied()];
    await updatePickups();
    expect(await statusOf(first)).toBe("PICKUP_WAIT");
    // 조회에 실패한 신청은 그대로 두고 나머지를 이어서 처리한다.
    track.mockRejectedValueOnce(new Error("연결 실패"));
    await updatePickups();
    expect([await statusOf(first), await statusOf(second)]).toEqual(["PICKUP_WAIT", "PICKED_UP"]);
  });

  it("조회하는 사이에 취소한 신청은 바꾸지 않는다", async () => {
    const id = await applied();
    track.mockImplementationOnce(async () => {
      await setStatus(id, "CANCELED");
      return "PICKED_UP";
    });
    await updatePickups();
    expect(await statusOf(id)).toBe("CANCELED");
  });
});

describe("매입 신청 내역 (FR-BB-04)", () => {
  it("최근 신청부터 보여준다", async () => {
    expect((await get("/api/buyback-requests")).body).toEqual({ requests: [], total: 0, page: 1, pageSize: 20 });
    const [first, second] = [await applied(), await applied()];
    const { body } = await get("/api/buyback-requests");
    expect(body.requests.map((row: { id: number }) => row.id)).toEqual([second, first]);
    expect(body.requests[0]).toEqual({
      id: second, requestNo: expect.any(String), status: "PICKUP_WAIT", payoutMethod: "POINT", createdAt: expect.any(String),
      finalAmount: null, firstTitle: "느린 산책", itemCount: 2, expectedAmount: 10000,
    });
  });

  it("도서별 신청 등급, 판정 등급, 매입가를 보여준다", async () => {
    const id = await applied();
    await pool.query("UPDATE buyback_items SET judged_grade = 'FAIR', final_price = 2000 WHERE requested_grade = 'BEST'");
    const { body } = await get(`/api/buyback-requests/${id}`);
    expect(body).toMatchObject({ id, status: "PICKUP_WAIT", returnFee: 0, pickupAddress: "(04524) 서울 중구 세종대로 110 3층" });
    expect(body.items).toEqual([
      {
        id: expect.any(Number), title: "느린 산책", coverUrl: null, requestedGrade: "BEST", expectedPrice: 6000,
        judgedGrade: "FAIR", finalPrice: 2000, decision: "PENDING",
      },
      {
        id: expect.any(Number), title: "느린 산책", coverUrl: null, requestedGrade: "GOOD", expectedPrice: 4000,
        judgedGrade: null, finalPrice: null, decision: "PENDING",
      },
    ]);
  });

  it("다른 회원의 신청은 보거나 취소할 수 없다", async () => {
    const id = await applied();
    const [, other] = await join();
    expect((await get("/api/buyback-requests", other)).body.total).toBe(0);
    expect((await get(`/api/buyback-requests/${id}`, other)).status).toBe(404);
    expect((await post(`/api/buyback-requests/${id}/cancel`, {}, other)).status).toBe(404);
    expect((await get("/api/buyback-requests", "session=wrong")).status).toBe(401);
    expect((await apply(undefined, {}, "session=wrong")).status).toBe(401);
  });
});

describe("매입 신청 취소 (FR-BB-05)", () => {
  const cancel = (id: number) => post(`/api/buyback-requests/${id}/cancel`);

  it("수거 대기이면 수거를 취소하고 취소로 바꾼다", async () => {
    const id = await applied();
    expect((await cancel(id)).status).toBe(204);
    expect(await statusOf(id)).toBe("CANCELED");
    expect(cancelPickup).toHaveBeenCalledExactlyOnceWith(pickup.mock.calls[0]![0].requestId);
    expect((await cancel(id)).body.code).toBe("ALREADY_CANCELED");
  });

  it("수거한 뒤에는 취소할 수 없다", async () => {
    const id = await applied();
    for (const status of ["PICKED_UP", "INSPECTING", "REPLY_WAIT", "CONFIRMED", "COMPLETED", "RETURNED"]) {
      await setStatus(id, status);
      expect((await cancel(id)).body.code).toBe("ALREADY_PICKED_UP");
      expect(await statusOf(id)).toBe(status);
    }
    expect(cancelPickup).not.toHaveBeenCalled();
  });

  it("그사이 택배 기사가 가져갔으면 수거 완료로 바꾸고 거절한다", async () => {
    const id = await applied();
    cancelPickup.mockResolvedValueOnce(false);
    const res = await cancel(id);
    expect([res.status, res.body.code]).toEqual([409, "ALREADY_PICKED_UP"]);
    expect(await statusOf(id)).toBe("PICKED_UP");
  });

  it("수거를 취소하지 못하면 수거 대기로 되돌린다", async () => {
    const id = await applied();
    cancelPickup.mockRejectedValueOnce(new Error("연결 실패"));
    expect((await cancel(id)).status).toBe(500);
    expect(await statusOf(id)).toBe("PICKUP_WAIT");
    expect((await cancel(id)).status).toBe(204);
  });

  it("동시에 두 번 눌러도 한 번만 취소한다", async () => {
    const id = await applied();
    const results = await Promise.all([cancel(id), cancel(id)]);
    expect(results.map((res) => res.status).sort()).toEqual([204, 409]);
    expect(cancelPickup).toHaveBeenCalledOnce();
  });
});
