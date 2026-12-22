import bcrypt from "bcrypt";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.ts";
import { pool, withTransaction } from "../src/db.ts";
import { calculateShippingFee } from "../src/modules/cart/shipping-fee.ts";
import { insertUser } from "../src/modules/users/users.repository.ts";
import { addBook, addBuybackBook, addMemberBook, addNew, resetDb } from "./book-fixtures.ts";

const password = "Test1234!";
const passwordHash = await bcrypt.hash(password, 4);

const createUser = (nickname: string, phone: string) =>
  withTransaction((conn) =>
    insertUser(conn, {
      email: `${phone}@example.com`, passwordHash, name: "김회원", nickname, phone,
      birthDate: "2000-01-02", role: "USER", pointBalance: 0,
    }),
  );

let me: number;
let cookie: string;
let book: number;

const add = (productId: unknown, quantity?: unknown) =>
  request(app).post("/api/cart-items").set("Cookie", cookie).send({ productId, quantity });
const change = (productId: unknown, quantity: unknown) =>
  request(app).patch(`/api/cart-items/${productId}`).set("Cookie", cookie).send({ quantity });
const remove = (productId: unknown) => request(app).delete(`/api/cart-items/${productId}`).set("Cookie", cookie);
const cart = async (query = "") => (await request(app).get(`/api/cart-items${query}`).set("Cookie", cookie)).body;
const items = async (): Promise<{ productId: number; quantity: number; status: string }[]> =>
  (await cart()).groups.flatMap((group: { items: object[] }) => group.items);
const setProduct = (id: number, values: object) => pool.query("UPDATE products SET ? WHERE id = ?", [values, id]);

beforeEach(async () => {
  await resetDb();
  me = await createUser("장바구니", "01011112222");
  const res = await request(app).post("/api/auth/login").send({ email: "01011112222@example.com", password });
  cookie = res.headers["set-cookie"]![0]!.split(";")[0]!;
  book = await addBook("달빛 서점");
});
afterAll(() => pool.end());

describe("장바구니 추가 (FR-OR-01)", () => {
  it("새 책은 같은 상품을 다시 담으면 수량을 더하고, 재고까지만 담는다", async () => {
    const id = await addNew(book); // 재고 10개
    expect((await add(id, 4)).status).toBe(204);
    const over = await add(id, 7);
    expect([over.status, over.body.code]).toEqual([409, "OUT_OF_STOCK"]);
    expect((await items())[0]!.quantity).toBe(4);
    expect((await add(id, 6)).status).toBe(204);
    expect((await items())[0]!.quantity).toBe(10);
  });

  it("처음부터 재고보다 많거나 1개 미만이면 담지 않는다", async () => {
    const id = await addNew(book);
    expect((await add(id, 11)).status).toBe(409);
    for (const bad of [0, -1, 1.5, "2", null]) expect((await add(id, bad)).status).toBe(400);
    expect(await items()).toEqual([]);
  });

  it("동시에 담아도 재고를 넘지 않는다", async () => {
    const id = await addNew(book);
    const statuses = (await Promise.all(Array.from({ length: 5 }, () => add(id, 3)))).map((res) => res.status);
    expect(statuses.sort()).toEqual([204, 204, 204, 409, 409]);
    expect((await items())[0]!.quantity).toBe(9);
  });

  it("중고 상품은 1개만 담고, 다시 담으면 이미 담긴 상품이라고 알린다", async () => {
    for (const id of [await addMemberBook(book), await addBuybackBook(book)]) {
      expect((await add(id, 2)).status).toBe(400);
      expect((await add(id)).status).toBe(204);
      expect((await add(id)).body.code).toBe("ALREADY_IN_CART");
    }
  });

  it("내가 판매하는 상품은 담을 수 없다", async () => {
    expect((await add(await addMemberBook(book, { seller_id: me }))).body.code).toBe("OWN_PRODUCT");
  });

  it("살 수 없는 상품은 담지 않고, 없는 상품은 404를 돌려준다", async () => {
    const id = await addMemberBook(book);
    for (const status of ["SOLD", "STOPPED", "DELETED"]) {
      await setProduct(id, { status });
      expect((await add(id)).body.code).toBe("NOT_ON_SALE");
    }
    await setProduct(id, { status: "HELD" });
    expect((await add(id)).body.code).toBe("PRODUCT_HELD");
    expect((await add(await addNew(book, "SOLD_OUT"))).body.code).toBe("OUT_OF_STOCK");
    expect((await add(999999)).status).toBe(404);
    expect((await add("abc")).status).toBe(400);
  });

  it("비회원은 401을 돌려준다", async () => {
    cookie = "";
    expect((await add(1)).body.code).toBe("LOGIN_REQUIRED");
    expect((await request(app).get("/api/cart-items")).status).toBe(401);
    expect((await change(1, 1)).status).toBe(401);
    expect((await remove(1)).status).toBe(401);
  });
});

describe("장바구니 조회 (FR-OR-02)", () => {
  it("북네스트 상품은 한 묶음으로, 회원 중고는 판매자별로 묶는다", async () => {
    const seller = await createUser("책장수", "01033334444");
    const [fresh, buyback] = [await addNew(book), await addBuybackBook(book)];
    const [first, second] = [await addMemberBook(book), await addMemberBook(book)];
    const other = await addMemberBook(book, { seller_id: seller });
    for (const id of [other, first, fresh, second, buyback]) await add(id);
    const groups = (await cart()).groups as { sellerNickname: string | null; items: { productId: number }[] }[];
    const ids = Object.fromEntries(
      groups.map((group) => [group.sellerNickname ?? "북네스트", group.items.map((item) => item.productId).sort((a, b) => a - b)]),
    );
    expect(groups[0]!.sellerNickname).toBeNull();
    expect(ids).toEqual({ 북네스트: [fresh, buyback], 독서왕: [first, second], 책장수: [other] });
  });

  it("판매 상태가 바뀐 상품을 표시하고 금액에서 뺀다", async () => {
    const id = await addMemberBook(book);
    await add(id);
    const cases = [
      [{ status: "SOLD" }, "SOLD"],
      [{ status: "DELETED" }, "SOLD"],
      [{ status: "STOPPED" }, "STOPPED"],
      [{ status: "HIDDEN", hidden_reason: "신고" }, "STOPPED"],
      [{ status: "HELD" }, "HELD"],
    ] as const;
    for (const [values, status] of cases) {
      await setProduct(id, values);
      const body = await cart(`?selected=${id}`);
      expect(body.groups[0].items[0]).toMatchObject({ status, selected: false });
      expect(body.totalAmount).toBe(0);
    }
    // 내가 결제하다 만 상품은 다시 살 수 있다.
    await setProduct(id, { status: "HELD", held_by: me });
    expect((await items())[0]!.status).toBe("AVAILABLE");
  });

  it("새 책이 품절되거나 재고가 담은 수량보다 적어지면 표시한다", async () => {
    const id = await addNew(book);
    await add(id, 5);
    await setProduct(id, { stock: 4 });
    expect((await items())[0]!.status).toBe("NOT_ENOUGH_STOCK");
    await setProduct(id, { stock: 0, status: "SOLD_OUT" });
    expect((await items())[0]!.status).toBe("SOLD_OUT");
  });

  it("가격이 바뀌면 담을 때 가격과 지금 가격을 함께 알려주고 지금 가격으로 계산한다", async () => {
    const id = await addNew(book, "ON_SALE", 18000);
    await add(id);
    await setProduct(id, { price: 21000 });
    const body = await cart();
    expect(body.groups[0].items[0]).toMatchObject({ price: 21000, priceWhenAdded: 18000 });
    expect(body.totalAmount).toBe(21000);
  });

  it("수량을 바꾸고 삭제한다. 재고보다 많으면 바꾸지 않는다", async () => {
    const id = await addNew(book);
    await add(id, 2);
    expect((await change(id, 10)).status).toBe(204);
    // 같은 수량으로 바꿔도 성공한다.
    expect((await change(id, 10)).status).toBe(204);
    expect((await change(id, 11)).body.code).toBe("OUT_OF_STOCK");
    expect((await change(id, 0)).status).toBe(400);
    expect((await items())[0]!.quantity).toBe(10);
    for (let i = 0; i < 2; i++) expect((await remove(id)).status).toBe(204);
    expect(await items()).toEqual([]);
    expect((await change(id, 1)).status).toBe(404);
  });

  it("중고 상품의 수량은 바꿀 수 없다", async () => {
    const id = await addMemberBook(book);
    await add(id);
    expect((await change(id, 2)).status).toBe(400);
  });

  it("다른 회원의 장바구니는 보거나 바꿀 수 없다", async () => {
    const id = await addNew(book);
    await add(id, 2);
    const mine = cookie;
    await createUser("다른회원", "01055556666");
    const res = await request(app).post("/api/auth/login").send({ email: "01055556666@example.com", password });
    cookie = res.headers["set-cookie"]![0]!.split(";")[0]!;
    expect(await items()).toEqual([]);
    expect((await change(id, 1)).status).toBe(404);
    await remove(id);
    cookie = mine;
    expect((await items())[0]!.quantity).toBe(2);
  });
});

describe("배송비 계산 (FR-OR-03)", () => {
  const item = (price: number, quantity = 1, shippingFee: number | null = null) => ({ price, quantity, shippingFee });

  it("북네스트 묶음은 20,000원부터 무료이다", () => {
    expect(calculateShippingFee(null, [item(19_999)])).toBe(2500);
    expect(calculateShippingFee(null, [item(20_000)])).toBe(0);
    expect(calculateShippingFee(null, [item(20_001)])).toBe(0);
    expect(calculateShippingFee(null, [item(5_000, 3), item(4_999)])).toBe(2500);
    expect(calculateShippingFee(null, [item(5_000, 3), item(5_000)])).toBe(0);
    expect(calculateShippingFee(null, [])).toBe(0);
  });

  it("회원 중고는 금액과 관계없이 판매자마다 한 번만 받고, 다르면 큰 금액을 받는다", () => {
    expect(calculateShippingFee(1, [item(50_000, 1, 3000), item(9_000, 1, 3000)])).toBe(3000);
    expect(calculateShippingFee(1, [item(9_000, 1, 2000), item(9_000, 1, 4000)])).toBe(4000);
    expect(calculateShippingFee(1, [item(9_000, 1, 0)])).toBe(0);
    expect(calculateShippingFee(1, [])).toBe(0);
  });

  it("선택한 상품만 계산한다", async () => {
    const seller = await createUser("책장수", "01033334444");
    const fresh = await addNew(book, "ON_SALE", 12000);
    const buyback = await addBuybackBook(book, { price: 8000 });
    const member = await addMemberBook(book, { price: 7000, shipping_fee: 3000 });
    const other = await addMemberBook(book, { price: 5000, shipping_fee: 1000, seller_id: seller });
    for (const id of [fresh, buyback, member, other]) await add(id);
    const amounts = async (query: string) => {
      const { itemsAmount, shippingFee, totalAmount } = await cart(query);
      return [itemsAmount, shippingFee, totalAmount];
    };
    expect(await amounts("")).toEqual([32000, 4000, 36000]);
    expect(await amounts(`?selected=${fresh}`)).toEqual([12000, 2500, 14500]);
    expect(await amounts(`?selected=${fresh},${member}`)).toEqual([19000, 5500, 24500]);
    expect(await amounts("?selected=")).toEqual([0, 0, 0]);
    expect((await request(app).get("/api/cart-items?selected=a").set("Cookie", cookie)).status).toBe(400);
  });
});
