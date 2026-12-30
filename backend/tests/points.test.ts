import bcrypt from "bcrypt";
import type { RowDataPacket } from "mysql2";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { allocate } from "../src/allocate.ts";
import { app } from "../src/app.ts";
import { pool, withTransaction } from "../src/db.ts";
import { checkPointUse, restorePoints, usePoints } from "../src/modules/points/points.service.ts";
import { insertUser } from "../src/modules/users/users.repository.ts";
import { addBook, addBuybackBook, addMemberBook, addNew, insert, resetDb } from "./book-fixtures.ts";

const password = "Test1234!";
const passwordHash = await bcrypt.hash(password, 4);
let me: number;
let cookie: string;
let book: number;

const preview = (items: string, point?: string) =>
  request(app).get("/api/order-previews").query({ items, ...(point !== undefined && { point }) }).set("Cookie", cookie);
const balance = async () =>
  (await pool.query<RowDataPacket[]>("SELECT point_balance AS n FROM users WHERE id = ?", [me]))[0][0]!.n;
const histories = async () =>
  (await pool.query<RowDataPacket[]>("SELECT amount, reason, order_id FROM point_histories ORDER BY id"))[0];
const addOrder = (orderNo: string) =>
  insert("orders", {
    order_no: orderNo, user_id: me, items_amount: 1000, pay_amount: 1000, recipient: "김수령",
    recipient_phone: "01012345678", zipcode: "00101", address: "주소", expires_at: new Date(),
  });

beforeEach(async () => {
  await resetDb();
  me = await withTransaction((conn) =>
    insertUser(conn, {
      email: "point@example.com", passwordHash, name: "김회원", nickname: "적립금", phone: "01011112222",
      birthDate: "2000-01-02", role: "USER", pointBalance: 5000,
    }),
  );
  const res = await request(app).post("/api/auth/login").send({ email: "point@example.com", password });
  cookie = res.headers["set-cookie"]![0]!.split(";")[0]!;
  book = await addBook("달빛 서점");
});
afterAll(() => pool.end());

describe("적립금 사용 조건 (FR-OR-07)", () => {
  const code = (amount: number, balance = 5000, itemsAmount = 10000) => {
    try {
      checkPointUse(amount, { balance, itemsAmount });
      return "OK";
    } catch (error) {
      return (error as { code: string }).code;
    }
  };

  it("1,000원 이상부터 100원 단위로 쓴다. 0원은 쓰지 않는 것이다", () => {
    expect([0, 1000, 1100].map((n) => code(n))).toEqual(["OK", "OK", "OK"]);
    expect([100, 900, 999, 1001, 1050].map((n) => code(n))).toEqual(Array(5).fill("INVALID_POINT"));
  });

  it("보유 적립금이나 상품 금액보다 많이 쓸 수 없다", () => {
    expect([code(5000), code(5100)]).toEqual(["OK", "POINT_NOT_ENOUGH"]);
    expect([code(3000, 5000, 3000), code(3000, 5000, 2999)]).toEqual(["OK", "POINT_OVER_AMOUNT"]);
  });
});

describe("적립금을 상품마다 나누기 (FR-PO-09)", () => {
  it("비율로 나누고 1원 미만은 버린 뒤, 남은 금액은 가장 큰 상품에 더한다", () => {
    expect(allocate(2000, [16200, 8900])).toEqual([1291, 709]);
    expect(allocate(1000, [100, 100, 100])).toEqual([334, 333, 333]);
    expect(allocate(0, [5000, 3000])).toEqual([0, 0]);
    expect(allocate(3000, [3000])).toEqual([3000]);
  });
});

describe("적립금 차감과 되돌리기 (FR-OR-07)", () => {
  it("먼저 빼고, 되돌리면 잔액과 내역이 맞는다", async () => {
    const order = await addOrder("P1");
    await withTransaction((conn) => usePoints(conn, me, order, 3000));
    expect(await balance()).toBe(2000);
    await withTransaction((conn) => restorePoints(conn, me, order, 3000));
    expect(await balance()).toBe(5000);
    expect(await histories()).toEqual([
      { amount: -3000, reason: "USE", order_id: order },
      { amount: 3000, reason: "RESTORE", order_id: order },
    ]);
  });

  it("같은 적립금을 동시에 10번 써도 한 번만 성공한다", async () => {
    const orders: number[] = [];
    for (let i = 0; i < 10; i++) orders.push(await addOrder(`P${i}`));
    const results = await Promise.allSettled(
      orders.map((order) => withTransaction((conn) => usePoints(conn, me, order, 5000))),
    );
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(await balance()).toBe(0);
    expect(await histories()).toHaveLength(1);
  });

  it("쓰지 않으면 내역을 남기지 않는다", async () => {
    const order = await addOrder("P1");
    await withTransaction(async (conn) => {
      await usePoints(conn, me, order, 0);
      await restorePoints(conn, me, order, 0);
    });
    expect(await histories()).toEqual([]);
  });
});

describe("결제 전 금액 (FR-OR-03, FR-OR-07)", () => {
  it("보내는 사람별로 묶고 상품 금액, 배송비, 적립금, 결제 금액을 나누어 알려준다", async () => {
    const fresh = await addNew(book, "ON_SALE", 6000);
    const buyback = await addBuybackBook(book, { price: 7900 });
    const member = await addMemberBook(book, { price: 9000, shipping_fee: 3000 });
    const res = await preview(`${member}:1,${fresh}:2,${buyback}:1`, "2000");
    expect(res.status).toBe(200);
    const { groups, ...amounts } = res.body;
    expect(amounts).toEqual({
      itemsAmount: 28900, discountAmount: 0, shippingFee: 5500, pointUsed: 2000, payAmount: 32400, pointBalance: 5000,
    });
    expect(groups.map((g: { itemsAmount: number; shippingFee: number }) => [g.itemsAmount, g.shippingFee])).toEqual([
      [19900, 2500], [9000, 3000],
    ]);
    // 금액만 계산하고 적립금은 빼지 않는다.
    expect(await balance()).toBe(5000);
  });

  it("적립금으로 상품 금액은 다 낼 수 있지만 배송비는 낼 수 없다", async () => {
    const id = await addMemberBook(book, { price: 3000, shipping_fee: 2000 });
    expect((await preview(`${id}:1`, "3000")).body.payAmount).toBe(2000);
    expect((await preview(`${id}:1`, "3100")).body.code).toBe("POINT_OVER_AMOUNT");
    expect((await preview(`${id}:1`, "900")).body.code).toBe("INVALID_POINT");
  });

  it("살 수 없는 상품이 있으면 제목과 까닭을 알려준다", async () => {
    const fresh = await addNew(book); // 재고 10개
    expect((await preview(`${fresh}:10`)).status).toBe(200);
    const over = await preview(`${fresh}:11`);
    expect([over.status, over.body.message]).toEqual([409, "달빛 서점: 재고가 부족합니다."]);
    const sold = await addMemberBook(book, { status: "SOLD" });
    expect((await preview(`${fresh}:1,${sold}:1`)).body.message).toBe("달빛 서점: 판매 완료된 상품입니다.");
    const mine = await addMemberBook(book, { seller_id: me });
    expect((await preview(`${mine}:1`)).body.code).toBe("OWN_PRODUCT");
    expect((await preview(`${await addMemberBook(book)}:2`)).status).toBe(400);
    expect((await preview("999999:1")).status).toBe(404);
  });

  it("잘못된 값은 400, 비회원은 401을 돌려준다", async () => {
    const id = await addNew(book);
    for (const items of ["", "abc", `${id}`, `${id}:0`, `${id}:-1`, `${id}:1,`, `${id}:1,${id}:1`]) {
      expect((await preview(items)).status, items).toBe(400);
    }
    for (const point of ["-1000", "1000.5", "abc", ""]) expect((await preview(`${id}:1`, point)).status).toBe(400);
    cookie = "";
    expect((await preview(`${id}:1`)).status).toBe(401);
  });
});
