import { rmSync } from "node:fs";
import bcrypt from "bcrypt";
import type { RowDataPacket } from "mysql2";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.ts";
import { pool, withTransaction } from "../src/db.ts";
import { expireOrders } from "../src/modules/orders/orders.service.ts";
import { checkOfferPrice, expireOffers } from "../src/modules/price-offers/price-offers.service.ts";
import { insertUser } from "../src/modules/users/users.repository.ts";
import { uploadFolder } from "../src/uploads.ts";
import { addBook, addMemberBook, addNew, insert, resetDb } from "./book-fixtures.ts";

const password = "Test1234!";
const passwordHash = await bcrypt.hash(password, 4);
const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(100, 1)]);
type User = { id: number; cookie: string; addressId: number };

let count = 0;
let seller: User;
let me: User;
let other: User;
let book: number;
let product: number;

const rows = async (sql: string, values: unknown[] = []) => (await pool.query<RowDataPacket[]>(sql, values))[0];
const notices = async (userId: number) =>
  (await rows("SELECT title, content FROM notifications WHERE user_id = ? ORDER BY id", [userId])).map((row) => [row.title, row.content]);
const statusOf = async (id: number) => (await rows("SELECT status FROM price_offers WHERE id = ?", [id]))[0]!.status;
const setProduct = (status: string) =>
  pool.query("UPDATE products SET status = ?, hidden_reason = IF(? = 'HIDDEN', '사유', NULL) WHERE id = ?", [status, status, product]);
const past = (id: number) => pool.query("UPDATE price_offers SET expires_at = NOW() - INTERVAL 1 SECOND WHERE id = ?", [id]);

async function join(nickname: string): Promise<User> {
  const n = ++count;
  const email = `offer${n}@example.com`;
  const id = await withTransaction((conn) =>
    insertUser(conn, {
      email, passwordHash, name: "김회원", nickname, phone: `0103${String(n).padStart(7, "0")}`,
      birthDate: "2000-01-02", role: "USER", pointBalance: 0,
    }),
  );
  const addressId = await insert("addresses", {
    user_id: id, recipient: "김수령", phone: "01012345678", zipcode: "00101", address: "달빛로 1", address_detail: "101호",
  });
  const res = await request(app).post("/api/auth/login").send({ email, password });
  return { id, addressId, cookie: res.headers["set-cookie"]![0]!.split(";")[0]! };
}

const post = (path: string, who: User | null, body: object = {}) =>
  request(app).post(path).set("Cookie", who?.cookie ?? "").send(body);
const get = (path: string, who: User | null = me) => request(app).get(path).set("Cookie", who?.cookie ?? "");
const offer = (price: unknown = 7000, who: User | null = me, id = product) => post(`/api/products/${id}/offers`, who, { price });
const accept = (id: number, who: User | null = seller) => post(`/api/price-offers/${id}/accept`, who);
const reject = (id: number, who: User | null = seller) => post(`/api/price-offers/${id}/reject`, who);
const mine = async (who = me) => (await get(`/api/price-offers?bookId=${book}`, who)).body.offers;
const order = (who = me, id = product) =>
  post("/api/orders", who, {
    items: [{ productId: id, quantity: 1 }], addressId: who.addressId, recipient: "이수령", phone: "02-123-4567",
  });
const pay = (o: { id: number; orderNo: string }, who = me) =>
  post(`/api/orders/${o.id}/pay`, who, { paymentKey: `mock-card-${o.orderNo}` });
const edit = (price: number, changes: object = {}) =>
  request(app).put(`/api/member-products/${product}`).set("Cookie", seller.cookie)
    .field({ grade: "GOOD", description: "설명", price: String(price), shippingFee: "3000", acceptsOffers: "true", keepImageUrls: "/api/product-images/a.jpg", ...changes });

async function accepted(price = 7000, who = me): Promise<number> {
  const { id } = (await offer(price, who)).body;
  expect((await accept(id)).status).toBe(204);
  return id;
}

beforeEach(async () => {
  await resetDb();
  seller = await join("책방주인");
  me = await join("흥정이");
  other = await join("다른이");
  book = await addBook("달빛 서점");
  product = await addMemberBook(book, {
    seller_id: seller.id, price: 9000, accepts_offers: true, image_urls: '["/api/product-images/a.jpg"]',
  });
});
afterAll(async () => {
  rmSync(uploadFolder("products"), { recursive: true, force: true });
  await pool.end();
});

describe("제안할 수 있는 가격 (FR-MK-17)", () => {
  it.each([
    [4400, 9000, false],
    [4500, 9000, true],
    [8900, 9000, true],
    [9000, 9000, false],
    [9100, 9000, false],
    [4600, 9300, false], // 50%는 4,650원
    [4700, 9300, true],
  ])("%i원을 판매가 %i원인 상품에 제안하면 %s", (price, listed, ok) => {
    const check = () => checkOfferPrice(price, listed);
    if (ok) expect(check).not.toThrow();
    else expect(check).toThrow("50% 이상");
  });
});

describe("가격 제안하기 (FR-MK-17)", () => {
  it("제안하면 48시간 동안 답을 기다리고 판매 회원에게 알린다", async () => {
    const res = await offer();
    expect(res.status).toBe(201);
    expect(
      await rows(
        `SELECT product_id, buyer_id, price, status, TIMESTAMPDIFF(MINUTE, NOW(), expires_at) BETWEEN 2878 AND 2880 AS due
           FROM price_offers WHERE id = ?`,
        [res.body.id],
      ),
    ).toEqual([{ product_id: product, buyer_id: me.id, price: 7000, status: "WAITING", due: 1 }]);
    expect(await notices(seller.id)).toEqual([
      ["가격 제안 등록", "「달빛 서점」 상품에 7,000원 제안이 들어왔습니다. 48시간 안에 답해 주세요."],
    ]);
    expect(await mine()).toEqual([{ productId: product, price: 7000, status: "WAITING", expiresAt: expect.any(String), count: 1 }]);
    expect(await mine(other)).toEqual([]);
  });

  it("100원 단위가 아니거나 범위를 벗어나면 400을 돌려준다", async () => {
    for (const price of [0, -100, 7050, 7000.5, "7000", null]) expect((await offer(price)).status).toBe(400);
    expect((await offer(4400)).body).toEqual({
      code: "PRICE_OUT_OF_RANGE", message: "판매가(9,000원)의 50% 이상, 판매가 미만으로 제안해 주세요.",
    });
    expect((await offer(9000)).body.code).toBe("PRICE_OUT_OF_RANGE");
    expect(await rows("SELECT id FROM price_offers")).toEqual([]);
  });

  it("제안을 받는 다른 회원의 판매 중 상품에만 제안할 수 있다", async () => {
    expect((await offer(7000, null)).status).toBe(401);
    expect((await offer(7000, seller)).body.code).toBe("OWN_PRODUCT");
    expect((await offer(7000, me, await addNew(book))).status).toBe(404);
    const closed = await addMemberBook(book, { seller_id: seller.id });
    expect((await offer(7000, me, closed)).body.code).toBe("OFFERS_NOT_ACCEPTED");
    for (const [status, code] of [["SOLD", 409], ["HIDDEN", 404], ["DELETED", 404]] as const) {
      await setProduct(status);
      expect((await offer()).status).toBe(code);
    }
  });

  it("답을 기다리는 제안은 1개, 모두 3번까지만 할 수 있다", async () => {
    const first = (await offer(5000)).body.id;
    expect((await offer(6000)).body.code).toBe("OFFER_WAITING");
    await reject(first);
    await reject((await offer(6000)).body.id);
    const third = (await offer(7000)).body.id;
    await reject(third);
    expect((await offer(8000)).body.code).toBe("OFFER_LIMIT");
    expect((await mine())[0]).toMatchObject({ price: 7000, status: "REJECTED", count: 3 });
    // 다른 회원의 횟수와는 따로 센다.
    expect((await offer(8000, other)).status).toBe(201);
  });

  it("동시에 여러 번 제안해도 하나만 저장한다", async () => {
    const results = await Promise.all([offer(5000), offer(6000), offer(7000)]);
    expect(results.map(({ status }) => status).sort()).toEqual([201, 409, 409]);
  });

  it("기한이 지난 제안은 예약 작업 전이라도 새 제안을 막지 않는다", async () => {
    const { id } = (await offer()).body;
    await past(id);
    expect((await mine())[0].status).toBe("EXPIRED");
    expect((await offer(8000)).status).toBe(201);
    expect(await statusOf(id)).toBe("EXPIRED");
  });
});

describe("제안에 답하기 (FR-MK-17)", () => {
  it("수락하면 24시간의 구매 기한을 주고 제안한 회원에게 알린다", async () => {
    const id = await accepted();
    const [row] = await rows(
      "SELECT status, TIMESTAMPDIFF(MINUTE, NOW(), expires_at) BETWEEN 1438 AND 1440 AS due FROM price_offers WHERE id = ?",
      [id],
    );
    expect(row).toEqual({ status: "ACCEPTED", due: 1 });
    expect(await notices(me.id)).toEqual([
      [
        "가격 제안 수락",
        "「달빛 서점」 상품을 24시간 동안 7,000원에 살 수 있습니다. 맡아 두지 않으므로 다른 회원이 먼저 살 수 있습니다.",
      ],
    ]);
    expect((await offer(8000)).body.code).toBe("OFFER_ACCEPTED");
  });

  it("거절하면 제안한 회원에게 알리고, 한 번만 답할 수 있다", async () => {
    const { id } = (await offer()).body;
    expect((await reject(id)).status).toBe(204);
    expect(await notices(me.id)).toEqual([["가격 제안 거절", "「달빛 서점」 상품의 7,000원 제안이 거절되었습니다."]]);
    expect((await accept(id)).body.code).toBe("OFFER_CLOSED");
    expect((await reject(id)).body.code).toBe("OFFER_CLOSED");
    expect(await statusOf(id)).toBe("REJECTED");
  });

  it("판매 회원만 답할 수 있고, 기한이 지났거나 팔린 상품이면 답할 수 없다", async () => {
    const { id } = (await offer()).body;
    expect((await accept(id, null)).status).toBe(401);
    expect((await accept(id, me)).status).toBe(404);
    expect((await accept(id, other)).status).toBe(404);
    expect((await accept(999_999)).status).toBe(404);
    await setProduct("SOLD");
    expect((await accept(id)).body.code).toBe("OFFER_CLOSED");
    await setProduct("ON_SALE");
    await order(other);
    expect((await accept(id)).body.code).toBe("PRODUCT_HELD");
    await setProduct("ON_SALE");
    await past(id);
    expect((await accept(id)).body.code).toBe("OFFER_CLOSED");
    expect(await statusOf(id)).toBe("WAITING");
  });

  it("받은 제안은 답을 기다리는 것부터 보여준다", async () => {
    const waiting = (await offer(6000)).body.id;
    await reject((await offer(8000, other)).body.id);
    const res = await get("/api/price-offers/received", seller);
    expect(res.body).toMatchObject({ total: 2, page: 1, pageSize: 20 });
    expect(res.body.offers[0]).toEqual({
      id: waiting, productId: product, bookId: book, title: "달빛 서점", coverUrl: null, grade: "GOOD", listedPrice: 9000,
      price: 6000, status: "WAITING", expiresAt: expect.any(String), createdAt: expect.any(String), buyerNickname: "흥정이",
    });
    expect(res.body.offers[1]).toMatchObject({ price: 8000, status: "REJECTED", buyerNickname: "다른이" });
    expect((await get("/api/price-offers/received", me)).body.offers).toEqual([]);
    expect((await get("/api/price-offers/received", null)).status).toBe(401);
    expect((await get("/api/member-products", seller)).body.products[0]).toMatchObject({ acceptsOffers: true, waitingOfferCount: 1 });
  });
});

describe("제안 만료 (FR-MK-17)", () => {
  it("48시간 안에 답이 없거나 24시간 안에 사지 않으면 만료하고 한 번만 알린다", async () => {
    const waiting = (await offer()).body.id;
    const bought = await accepted(8000, other);
    await expireOffers();
    expect([await statusOf(waiting), await statusOf(bought)]).toEqual(["WAITING", "ACCEPTED"]);
    await past(waiting);
    await past(bought);
    await Promise.all([expireOffers(), expireOffers()]);
    expect([await statusOf(waiting), await statusOf(bought)]).toEqual(["EXPIRED", "EXPIRED"]);
    expect(await notices(me.id)).toEqual([
      ["가격 제안 만료", "「달빛 서점」 상품의 7,000원 제안이 만료되었습니다. 48시간 안에 답이 없었습니다."],
    ]);
    expect((await notices(other.id)).slice(1)).toEqual([
      ["가격 제안 만료", "「달빛 서점」 상품의 8,000원 제안이 만료되었습니다. 24시간 안에 구매하지 않았습니다."],
    ]);
  });

  it("판매가가 바뀌면 답을 기다리는 제안만 만료하고, 수락한 제안은 지킨다", async () => {
    const waiting = (await offer()).body.id;
    const promised = await accepted(8000, other);
    expect((await edit(9000, { description: "가격은 그대로" })).status).toBe(204);
    expect(await statusOf(waiting)).toBe("WAITING");
    expect((await edit(9500)).status).toBe(204);
    expect([await statusOf(waiting), await statusOf(promised)]).toEqual(["EXPIRED", "ACCEPTED"]);
    expect(await notices(me.id)).toEqual([
      ["가격 제안 만료", "「달빛 서점」 상품의 7,000원 제안이 만료되었습니다. 판매가가 바뀌었습니다."],
    ]);
  });

  it("상품이 팔리거나 삭제되면 남은 제안을 만료한다", async () => {
    const { id } = (await offer()).body;
    await request(app).delete(`/api/member-products/${product}`).set("Cookie", seller.cookie);
    expect((await mine())[0].status).toBe("EXPIRED");
    await expireOffers();
    expect(await statusOf(id)).toBe("EXPIRED");
    expect((await notices(me.id))[0]![1]).toContain("더 이상 판매하지 않는 상품입니다.");
  });

  it("제안한 회원이 탈퇴하면 끝나지 않은 제안을 만료한다", async () => {
    const { id } = (await offer()).body;
    const res = await request(app).delete("/api/users/me").set("Cookie", me.cookie).send({ agreed: true });
    expect(res.status).toBe(204);
    expect(await statusOf(id)).toBe("EXPIRED");
    const { offers } = (await get("/api/price-offers/received", seller)).body;
    expect(offers[0]).toMatchObject({ status: "EXPIRED", buyerNickname: "탈퇴한 회원" });
  });
});

describe("제안 가격으로 구매 (FR-MK-17)", () => {
  const preview = async (who = me) =>
    (await get(`/api/order-previews?items=${product}:1`, who)).body;

  it("장바구니, 구매 화면, 주문에 제안한 가격을 쓰고, 결제하면 사용한 제안이 된다", async () => {
    const id = await accepted();
    expect(await preview()).toMatchObject({ itemsAmount: 7000, shippingFee: 3000, payAmount: 10000 });
    expect((await preview()).groups[0].items[0]).toMatchObject({ price: 7000, offered: true });
    await post("/api/cart-items", me, { productId: product });
    const cart = (await get("/api/cart-items")).body;
    expect(cart).toMatchObject({ itemsAmount: 7000, totalAmount: 10000 });
    expect(cart.groups[0].items[0]).toMatchObject({ price: 7000, offered: true });

    const res = await order();
    expect(res.body.payAmount).toBe(10000);
    expect((await pay(res.body)).body.status).toBe("PAID");
    expect(await statusOf(id)).toBe("USED");
    expect((await rows("SELECT unit_price FROM order_items"))[0]!.unit_price).toBe(7000);
  });

  it("다른 회원은 판매가로 사고, 먼저 사면 제안은 만료된다", async () => {
    const id = await accepted();
    expect((await preview(other)).itemsAmount).toBe(9000);
    expect((await preview(other)).groups[0].items[0].offered).toBe(false);
    const res = await order(other);
    expect(res.body.payAmount).toBe(12000);
    await pay(res.body, other);
    expect(await statusOf(id)).toBe("ACCEPTED");
    expect((await order()).status).toBe(409);
    await expireOffers();
    expect(await statusOf(id)).toBe("EXPIRED");
  });

  it("구매 기한이 지나면 판매가로 산다", async () => {
    const id = await accepted();
    await past(id);
    expect((await preview()).itemsAmount).toBe(9000);
    const res = await order();
    expect(res.body.payAmount).toBe(12000);
    await pay(res.body);
    expect(await statusOf(id)).toBe("ACCEPTED");
    await expireOffers();
    expect(await statusOf(id)).toBe("EXPIRED");
  });

  it("결제하는 동안 기한이 지나도 제안한 가격으로 결제를 마친다", async () => {
    const id = await accepted();
    const res = await order();
    // 주문을 만든 뒤에 기한이 지난 상황
    await pool.query("UPDATE orders SET created_at = NOW() - INTERVAL 5 MINUTE WHERE id = ?", [res.body.id]);
    await past(id);
    await expireOffers();
    expect(await statusOf(id)).toBe("ACCEPTED");
    expect((await pay(res.body)).body).toMatchObject({ status: "PAID", payAmount: 10000 });
    expect(await statusOf(id)).toBe("USED");
  });

  it("결제하지 않고 끝나면 기한 안에 다시 제안한 가격으로 살 수 있다", async () => {
    const id = await accepted();
    const first = (await order()).body;
    await pool.query("UPDATE orders SET expires_at = NOW() - INTERVAL 1 SECOND WHERE id = ?", [first.id]);
    await expireOrders();
    expect(await statusOf(id)).toBe("ACCEPTED");
    expect((await order()).body.payAmount).toBe(10000);
  });

  it("수락한 뒤 판매가가 더 싸지면 판매가로, 비싸지면 제안한 가격으로 산다", async () => {
    await accepted();
    await edit(6500);
    expect((await preview()).itemsAmount).toBe(6500);
    expect((await preview()).groups[0].items[0].offered).toBe(false);
    await edit(9900);
    expect((await preview()).itemsAmount).toBe(7000);
  });
});

describe("가격 제안을 받을지 정하기 (FR-MK-17)", () => {
  it("등록과 수정에서 정하고 도서 상세에 보여준다", async () => {
    await pool.query("UPDATE users SET bank_name = '신한은행', account_number = '110123456789', account_holder = '김회원' WHERE id = ?", [seller.id]);
    const { isbn } = (await rows("SELECT isbn FROM books WHERE id = ?", [book]))[0]!;
    const sell = (changes: object) =>
      request(app).post("/api/member-products").set("Cookie", seller.cookie)
        .field({ isbn, grade: "GOOD", description: "설명", price: "9000", shippingFee: "3000", ...changes }).attach("images", jpg, "a.jpg");
    const on = (await sell({ acceptsOffers: "true" })).body.id;
    const off = (await sell({})).body.id;
    expect((await sell({ acceptsOffers: "yes" })).status).toBe(400);
    expect((await edit(9000, { acceptsOffers: "false" })).status).toBe(204);
    expect((await get(`/api/member-products/${product}`, seller)).body.acceptsOffers).toBe(false);
    const { memberProducts } = (await get(`/api/books/${book}`)).body;
    const flags = Object.fromEntries(memberProducts.map((p: { id: number; acceptsOffers: boolean }) => [p.id, p.acceptsOffers]));
    expect(flags).toEqual({ [product]: false, [on]: true, [off]: false });
  });
});
