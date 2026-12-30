import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import bcrypt from "bcrypt";
import { app } from "../src/app.ts";
import { pool, withTransaction } from "../src/db.ts";
import { insertUser } from "../src/modules/users/users.repository.ts";
import { addBook, addBuybackBook, addMemberBook, addNew, insert, resetDb } from "./book-fixtures.ts";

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
let sellers: number[];
let books: number[];

const url = "/api/cart-combinations";
const put = (...ids: number[]) =>
  Promise.all(ids.map((product_id) => insert("cart_items", { user_id: me, product_id, quantity: 1, price_when_added: 1000 })));
const find = (selected: number[], conditions: object = {}) =>
  request(app).get(url).query({ selected: selected.join(","), types: "NEW,BUYBACK,MEMBER", minGrade: "FAIR", ...conditions }).set("Cookie", cookie);
const apply = (body: object) => request(app).post(url).set("Cookie", cookie).send(body);
const setProduct = (id: number, values: object) => pool.query("UPDATE products SET ? WHERE id = ?", [values, id]);
const inCart = async (): Promise<number[]> => {
  const [rows] = await pool.query("SELECT product_id AS id FROM cart_items WHERE user_id = ? ORDER BY product_id", [me]);
  return (rows as { id: number }[]).map((row) => row.id);
};
type Combination = { totalAmount: number; groups: { items: { productId: number; price: number }[] }[] };
const lines = (combination: Combination) =>
  combination.groups.flatMap((group) => group.items).map(({ productId, price }) => ({ productId, price }));
const ids = (combination: Combination) => lines(combination).map((item) => item.productId).sort((a, b) => a - b);
const toApply = (combination: Combination) => ({ items: lines(combination), totalAmount: combination.totalAmount });
const sale = (book: number, seller: number, price: number, shipping_fee: number, changes: object = {}) =>
  addMemberBook(books[book]!, { seller_id: sellers[seller], price, shipping_fee, ...changes });

beforeEach(async () => {
  await resetDb();
  me = await createUser("사는이", "01011110000");
  sellers = [await createUser("책방일", "01011110001"), await createUser("책방이", "01011110002"), await createUser("책방삼", "01011110003")];
  books = [await addBook("첫째 책"), await addBook("둘째 책"), await addBook("셋째 책")];
  const res = await request(app).post("/api/auth/login").send({ email: "01011110000@example.com", password });
  cookie = res.headers["set-cookie"]![0]!.split(";")[0]!;
});

// 기술 정의서 7.6의 예. 따로 사면 16,000원, 한 판매자에게 사면 14,000원이다.
async function example() {
  const separate = [await sale(0, 0, 5500, 2500), await sale(1, 1, 5000, 3000)];
  const together = [await sale(0, 2, 6000, 2500), await sale(1, 2, 5500, 2500)];
  await put(...separate);
  return { separate, together };
}

describe("조합 찾기 (FR-OR-11)", () => {
  it("지금 조합과 가장 싼 조합을 함께 보여주고 장바구니는 바꾸지 않는다", async () => {
    const { separate, together } = await example();
    const res = await find(separate);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ duplicated: [], unmatched: [], isBetter: true, current: { totalAmount: 16_000 }, best: { totalAmount: 14_000 } });
    expect(ids(res.body.current)).toEqual(separate);
    expect(ids(res.body.best)).toEqual(together);
    expect(res.body.best.groups).toMatchObject([{ sellerNickname: "책방삼", itemsAmount: 11_500, shippingFee: 2500 }]);
    expect(await inCart()).toEqual(separate);
  });

  it("지금 조합이 이미 가장 싸면 알려준다", async () => {
    const { separate, together } = await example();
    await pool.query("DELETE FROM cart_items");
    await put(...together);
    expect((await find(together)).body).toMatchObject({ isBetter: false, current: { totalAmount: 14_000 }, best: { totalAmount: 14_000 } });
    expect(separate).toHaveLength(2);
  });

  it("금액이 같아도 배송 수가 줄면 더 나은 조합이다", async () => {
    const mine = [await sale(0, 0, 5000, 0), await sale(1, 1, 5000, 0)];
    const together = [await sale(0, 2, 5000, 0), await sale(1, 2, 5000, 0)];
    await put(...mine);
    const { body } = await find(mine);
    expect([body.isBetter, body.current.totalAmount, body.best.totalAmount]).toEqual([true, 10_000, 10_000]);
    expect(ids(body.best)).toEqual(together);
  });

  it("묶음 할인과 수락된 제안 가격을 반영한다", async () => {
    const mine = [await sale(0, 0, 9000, 0), await sale(1, 1, 9000, 0)];
    const together = [await sale(0, 2, 10_000, 0), await sale(1, 2, 10_000, 0)];
    await put(...mine);
    expect((await find(mine)).body.isBetter).toBe(false);
    await pool.query("UPDATE users SET bundle_discount = 1000 WHERE id = ?", [sellers[2]]);
    await insert("price_offers", {
      product_id: together[0], buyer_id: me, price: 8000, status: "ACCEPTED",
      expires_at: new Date(Date.now() + 3_600_000),
    });
    const { best } = (await find(mine)).body;
    expect([best.itemsAmount, best.discountAmount, best.totalAmount]).toEqual([18_000, 1000, 17_000]);
  });

  it("판매 유형과 가장 낮은 등급을 지키고, 살 수 없는 상품과 내 상품은 넣지 않는다", async () => {
    const mine = [await addNew(books[0]!), await addNew(books[1]!)];
    await put(...mine);
    await sale(0, 0, 1000, 0, { grade: "FAIR" });
    const good = await sale(0, 0, 3000, 0, { grade: "GOOD" });
    const best = await sale(0, 0, 4000, 0, { grade: "BEST" });
    const buyback = await addBuybackBook(books[1]!, { price: 2000, grade: "BEST" });
    await sale(1, 0, 500, 0, { status: "SOLD", grade: "BEST" });
    await sale(1, 0, 500, 0, { status: "HELD", held_by: sellers[1], grade: "BEST" });
    await addMemberBook(books[1]!, { seller_id: me, price: 500, shipping_fee: 0, grade: "BEST" });

    expect(ids((await find(mine, { minGrade: "GOOD" })).body.best)).toEqual([good, buyback].sort((a, b) => a - b));
    expect(ids((await find(mine, { minGrade: "BEST" })).body.best)).toEqual([best, buyback].sort((a, b) => a - b));
    expect(ids((await find(mine, { minGrade: "BEST", types: "NEW,MEMBER" })).body.best)).toEqual([mine[1]!, best].sort((a, b) => a - b));
    expect(ids((await find(mine, { types: "NEW" })).body.best)).toEqual(mine);
  });

  it("조건에 맞는 상품이 없는 도서는 알려주고 나머지로 찾는다", async () => {
    const mine = [await sale(0, 0, 5000, 3000), await addNew(books[1]!)];
    const cheaper = await sale(0, 1, 5000, 1000);
    await put(...mine);
    const { body } = await find(mine, { types: "MEMBER" });
    expect(body).toMatchObject({ unmatched: [{ title: "둘째 책" }], current: { totalAmount: 8000 }, best: { totalAmount: 6000 } });
    expect(ids(body.best)).toEqual([cheaper]);
    expect((await find(mine, { types: "BUYBACK" })).body).toMatchObject({ current: null, best: null, isBetter: false, unmatched: { length: 2 } });
  });

  it("같은 도서를 2권 이상 담았으면 빼고 알려준다", async () => {
    const { separate } = await example();
    const fresh = await addNew(books[2]!);
    await insert("cart_items", { user_id: me, product_id: fresh, quantity: 2, price_when_added: 1000 });
    expect((await find([...separate, fresh])).body).toMatchObject({ duplicated: [{ title: "셋째 책" }], best: { totalAmount: 14_000 } });
    // 상품이 달라도 같은 도서이면 2권이다. 남은 도서가 1권이면 찾지 않는다.
    const used = await sale(1, 0, 9000, 0);
    await put(used);
    const res = await find([...separate, fresh]);
    expect([res.status, res.body.code]).toEqual([400, "INVALID_BOOK_COUNT"]);
  });

  it("도서는 2권부터 10권까지 고를 수 있다", async () => {
    const products: number[] = [];
    for (let index = 0; index < 11; index++) products.push(await addNew(await addBook(`책 ${index}`)));
    await put(...products);
    expect((await find(products.slice(0, 1))).status).toBe(400);
    expect((await find(products.slice(0, 2))).status).toBe(200);
    expect((await find(products.slice(0, 10))).status).toBe(200);
    expect((await find(products)).status).toBe(400);
  });

  it("잘못된 값과 장바구니에 없는 상품, 로그인하지 않은 요청을 막는다", async () => {
    const { separate, together } = await example();
    for (const wrong of [{ selected: "" }, { selected: "a" }, { types: "" }, { types: "OLD" }, { minGrade: "REJECT" }]) {
      expect((await find(separate, wrong)).status, JSON.stringify(wrong)).toBe(400);
    }
    expect((await find(together)).body.code).toBe("CART_CHANGED");
    cookie = "";
    expect((await find(separate)).status).toBe(401);
    expect((await apply({})).status).toBe(401);
  });
});

describe("찾은 조합 적용 (FR-OR-11)", () => {
  it("고른 도서만 찾은 조합으로 바꾸고 다른 상품은 그대로 둔다", async () => {
    const { separate, together } = await example();
    const other = await addNew(books[2]!);
    await put(other);
    const { best } = (await find(separate)).body;
    expect((await apply(toApply(best))).status).toBe(204);
    expect(await inCart()).toEqual([...together, other].sort((a, b) => a - b));
    // 이미 바꾼 조합을 다시 보내도 장바구니는 그대로이다.
    expect((await apply(toApply(best))).status).toBe(204);
    expect(await inCart()).toEqual([...together, other].sort((a, b) => a - b));
  });

  it.each([
    ["판매 상태", { status: "SOLD" }],
    ["가격", { price: 5400 }],
    ["배송비", { shipping_fee: 4000 }],
  ])("그사이 %s가 바뀌었으면 장바구니를 바꾸지 않는다", async (_name, values) => {
    const { separate, together } = await example();
    const { best } = (await find(separate)).body;
    await setProduct(together[1]!, values);
    const res = await apply(toApply(best));
    expect([res.status, res.body.code]).toEqual([409, "COMBINATION_CHANGED"]);
    expect(await inCart()).toEqual(separate);
  });

  it("그사이 묶음 할인이나 장바구니가 바뀌었으면 바꾸지 않는다", async () => {
    const { separate } = await example();
    const { best } = (await find(separate)).body;
    await pool.query("UPDATE users SET bundle_discount = 500 WHERE id = ?", [sellers[2]]);
    expect((await apply(toApply(best))).status).toBe(409);
    await pool.query("UPDATE users SET bundle_discount = NULL");
    await pool.query("DELETE FROM cart_items WHERE product_id = ?", [separate[0]]);
    expect((await apply(toApply(best))).status).toBe(409);
    expect(await inCart()).toEqual([separate[1]]);
  });

  it("장바구니에 없는 도서나 내 상품, 잘못된 값은 담을 수 없다", async () => {
    const { separate } = await example();
    const fresh = await addNew(books[2]!, "ON_SALE", 20_000);
    expect((await apply({ items: [{ productId: fresh, price: 20_000 }], totalAmount: 20_000 })).status).toBe(409);
    const own = await addMemberBook(books[0]!, { seller_id: me, price: 1000, shipping_fee: 0 });
    expect((await apply({ items: [{ productId: own, price: 1000 }], totalAmount: 1000 })).status).toBe(409);
    for (const wrong of [{}, { items: [], totalAmount: 1 }, { items: [{ productId: own }], totalAmount: 1 }]) {
      expect((await apply(wrong)).status).toBe(400);
    }
    expect(await inCart()).toEqual(separate);
  });
});
