import { existsSync, readdirSync, rmSync } from "node:fs";
import bcrypt from "bcrypt";
import type { RowDataPacket } from "mysql2";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.ts";
import { pool, withTransaction } from "../src/db.ts";
import { insertUser } from "../src/modules/users/users.repository.ts";
import { uploadFolder } from "../src/uploads.ts";
import { addBook, addBuybackBook, addMemberBook, addNew, insert, resetDb } from "./book-fixtures.ts";

const password = "Test1234!";
const passwordHash = await bcrypt.hash(password, 4);
const folder = uploadFolder("products");
const files = () => (existsSync(folder) ? readdirSync(folder) : []);
const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(100, 1)]);
// 모의 도서 정보 API에 있는 책. 정가 16,800원
const ISBN = "9788900000015";

let phone = 5000_0000;
let count = 0;
let me: number;
let cookie: string;

const rows = async (sql: string, values: unknown[] = []) => (await pool.query<RowDataPacket[]>(sql, values))[0];
const get = (path: string, who = cookie) => request(app).get(path).set("Cookie", who);
const remove = (id: number, who = cookie) => request(app).delete(`/api/member-products/${id}`).set("Cookie", who).send({});
const mine = async (who = cookie) => (await get("/api/member-products", who)).body;

type Input = { fields?: Record<string, string | undefined>; images?: Buffer[]; keep?: string[] };
const basic = { grade: "GOOD", description: "모서리가 조금 접혔어요.", price: "9000", shippingFee: "3000" };
function send(method: "post" | "put", path: string, values: Record<string, string | undefined>, { images = [], keep = [] }: Input, who: string) {
  const form = request(app)[method](path).set("Cookie", who);
  for (const [name, value] of Object.entries(values)) if (value !== undefined) form.field(name, value);
  for (const url of keep) form.field("keepImageUrls", url);
  images.forEach((image, i) => form.attach("images", image, `내 책 ${i}.jpg`));
  return form;
}
const sell = (input: Input = {}, who = cookie) =>
  send("post", "/api/member-products", { isbn: ISBN, ...basic, ...input.fields }, { images: [jpg], ...input }, who);
const edit = (id: number, input: Input = {}, who = cookie) =>
  send("put", `/api/member-products/${id}`, { ...basic, ...input.fields }, input, who);

async function join(nickname: string, withAccount = true): Promise<[number, string]> {
  const email = `user${++phone}@example.com`;
  const id = await withTransaction((conn) =>
    insertUser(conn, {
      email, passwordHash, name: "김회원", nickname, phone: `010${phone}`, birthDate: "2000-01-02", role: "USER",
      pointBalance: 0,
    }),
  );
  if (withAccount) {
    await pool.query("UPDATE users SET bank_name = '신한은행', account_number = '110123456789', account_holder = '김회원' WHERE id = ?", [id]);
  }
  const res = await request(app).post("/api/auth/login").send({ email, password });
  return [id, res.headers["set-cookie"]![0]!.split(";")[0]!];
}

// 상품을 주문한 것처럼 만든다.
async function order(productId: number, { item = "ORDERED", delivery = "READY", price = 9000, discount = 0, ago = "1 DAY" } = {}) {
  const orderId = await insert("orders", {
    order_no: `M${++count}`, user_id: me, status: "PAID", items_amount: 1000, pay_amount: 1000,
    recipient: "김수령", recipient_phone: "01012345678", zipcode: "00101", address: "주소", expires_at: new Date(),
  });
  const deliveryId = await insert("deliveries", { order_id: orderId, status: delivery });
  const id = await insert("order_items", {
    order_id: orderId, delivery_id: deliveryId, product_id: productId, unit_price: price, discount_amount: discount, status: item,
  });
  if (item === "CONFIRMED") await pool.query(`UPDATE order_items SET confirmed_at = NOW() - INTERVAL ${ago} WHERE id = ?`, [id]);
}

beforeEach(async () => {
  await resetDb();
  rmSync(folder, { recursive: true, force: true });
  [me, cookie] = await join("책방주인");
});

afterAll(async () => {
  rmSync(folder, { recursive: true, force: true });
  await pool.end();
});

describe("전 주인의 한 줄 (FR-MK-15)", () => {
  const noteOf = async (bookId: number) => (await request(app).get(`/api/books/${bookId}`)).body.memberProducts[0].ownerNote;

  it("등록하고 수정한 한 줄을 회원 중고 목록과 수정 화면에 돌려준다", async () => {
    const { id, bookId } = (await sell({ fields: { ownerNote: "  비 오는 날\r\n읽기 좋아요. " } })).body;
    expect(await noteOf(bookId)).toBe("비 오는 날 읽기 좋아요.");
    const product = (await get(`/api/member-products/${id}`)).body;
    expect(product.ownerNote).toBe("비 오는 날 읽기 좋아요.");
    expect((await edit(id, { fields: { ownerNote: "세 번 읽었어요." }, keep: product.imageUrls })).status).toBe(204);
    expect(await noteOf(bookId)).toBe("세 번 읽었어요.");
    expect((await edit(id, { fields: { ownerNote: " " }, keep: product.imageUrls })).status).toBe(204);
    expect(await noteOf(bookId)).toBeNull();
  });

  it("100자까지 입력할 수 있다", async () => {
    expect((await sell({ fields: { ownerNote: "가".repeat(100) } })).status).toBe(201);
    const res = await sell({ fields: { ownerNote: "가".repeat(101) } });
    expect(res.status).toBe(400);
    expect(res.body.message).toBe("한 줄은 100자까지 입력할 수 있습니다.");
  });

  it("연락처가 있으면 등록도 수정도 하지 않는다", async () => {
    const res = await sell({ fields: { ownerNote: "문의는 010-1234-5678" } });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      code: "CONTACT_NOT_ALLOWED", message: "한 줄에 전화번호를 적을 수 없습니다. 지우고 다시 등록해 주세요.",
    });
    expect(files()).toEqual([]);
    const { id, bookId } = (await sell({ fields: { ownerNote: "좋은 책" } })).body;
    expect((await edit(id, { fields: { ownerNote: "www.example.com" }, images: [jpg] })).body.code).toBe("CONTACT_NOT_ALLOWED");
    expect(await noteOf(bookId)).toBe("좋은 책");
    expect(files()).toHaveLength(1);
  });
});

describe("판매 등록 (FR-MK-01)", () => {
  it("처음 보는 도서이면 도서 정보를 저장하고 회원 중고 탭에 보여준다", async () => {
    const res = await sell({ images: [jpg, jpg] });
    expect(res.status).toBe(201);
    const { body } = await request(app).get(`/api/books/${res.body.bookId}`);
    expect(body).toMatchObject({ isbn: ISBN, title: "달빛 서점의 고양이", listPrice: 16800 });
    expect(body.memberProducts).toEqual([
      {
        id: res.body.id, grade: "GOOD", price: 9000, shippingFee: 3000, description: basic.description,
        ownerNote: null, imageUrls: expect.any(Array), sellerId: me, sellerNickname: "책방주인", sellerRating: null,
        questionCount: 0, acceptsOffers: false,
      },
    ]);
    const [url] = body.memberProducts[0].imageUrls;
    expect(files()).toHaveLength(2);
    expect((await request(app).get(url)).status).toBe(200);
  });

  it("이미 있는 도서이면 관리자가 확인한 도서 정보를 바꾸지 않는다", async () => {
    const bookId = await addBook("관리자가 고친 제목", { isbn: ISBN, list_price: 10000, description: "소개" });
    expect((await sell()).body.bookId).toBe(bookId);
    expect(await rows("SELECT title, list_price, description FROM books")).toEqual([
      { title: "관리자가 고친 제목", list_price: 10000, description: "소개" },
    ]);
    // 정가도 저장된 값으로 확인한다.
    expect((await sell({ fields: { price: "10100" } })).body.code).toBe("PRICE_OUT_OF_RANGE");
  });

  it("정산 계좌가 없으면 등록할 수 없다", async () => {
    const [, who] = await join("계좌없음", false);
    expect((await get("/api/member-products/seller-status", who)).body).toEqual({ hasAccount: false, restrictedUntil: null });
    const res = await sell({}, who);
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("SETTLEMENT_ACCOUNT_REQUIRED");
    expect(files()).toEqual([]);
    expect(await rows("SELECT id FROM products")).toEqual([]);
  });

  it("판매 제한 중이면 등록할 수 없고, 기간이 끝나면 등록할 수 있다", async () => {
    await pool.query("UPDATE users SET sell_restricted_until = NOW() + INTERVAL 1 MINUTE WHERE id = ?", [me]);
    const res = await sell();
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("SELLING_RESTRICTED");
    expect((await get("/api/member-products/seller-status")).body.restrictedUntil).toEqual(expect.any(String));
    await pool.query("UPDATE users SET sell_restricted_until = NOW() - INTERVAL 1 SECOND WHERE id = ?", [me]);
    expect((await get("/api/member-products/seller-status")).body).toEqual({ hasAccount: true, restrictedUntil: null });
    expect((await sell()).status).toBe(201);
  });

  it("판매가는 정가 이하이고 100원 단위여야 한다", async () => {
    for (const price of ["100", "16800"]) expect((await sell({ fields: { price } })).status).toBe(201);
    expect((await sell({ fields: { price: "16900" } })).body.code).toBe("PRICE_OUT_OF_RANGE");
    for (const price of ["16801", "9050", "0", "00", "-100", "1e3", "", undefined]) {
      expect((await sell({ fields: { price } })).body.code).toBe("INVALID_INPUT");
    }
  });

  it("배송비는 0원부터 4,000원까지 받는다", async () => {
    for (const shippingFee of ["0", "4000"]) expect((await sell({ fields: { shippingFee } })).status).toBe(201);
    for (const shippingFee of ["4001", "-1", "", undefined]) {
      expect((await sell({ fields: { shippingFee } })).body.code).toBe("INVALID_INPUT");
    }
  });

  it("사진은 1장부터 5장까지 받는다", async () => {
    expect((await sell({ images: [] })).body.code).toBe("IMAGE_REQUIRED");
    expect((await sell({ images: Array(5).fill(jpg) })).status).toBe(201);
    expect((await sell({ images: Array(6).fill(jpg) })).body).toEqual({
      code: "INVALID_IMAGE", message: "사진은 5장까지 올릴 수 있습니다.",
    });
    expect((await sell({ images: [jpg, Buffer.from("사진 아님")] })).body.code).toBe("INVALID_IMAGE");
    expect((await sell({ images: [Buffer.concat([jpg, Buffer.alloc(4 * 1024 * 1024)])] })).body.code).toBe("INVALID_IMAGE");
    expect(files()).toHaveLength(5);
  });

  it("필수 항목이 없거나 잘못되면 등록하지 않는다", async () => {
    const bad = [{ grade: "NEW" }, { grade: undefined }, { description: "  " }, { description: "가".repeat(501) }, { isbn: "123" }];
    for (const fields of bad) expect((await sell({ fields })).body.code).toBe("INVALID_INPUT");
    expect((await sell({ fields: { description: "가".repeat(500) } })).status).toBe(201);
    expect((await sell({ fields: { isbn: "9788900000008" } })).body.code).toBe("BOOK_INFO_NOT_FOUND");
    expect((await sell({ fields: { isbn: "9788900009999" } })).status).toBe(503);
    expect(files()).toHaveLength(1);
  });

  it("관심 도서로 등록한 회원에게 알리고, 판매 회원 자신에게는 알리지 않는다", async () => {
    const bookId = await addBook("달빛 서점의 고양이", { isbn: ISBN });
    const [wisher] = await join("기다린회원");
    for (const userId of [me, wisher]) await insert("wishlists", { user_id: userId, book_id: bookId });
    await sell();
    expect(await rows("SELECT user_id, type, content, link_path FROM notifications")).toEqual([
      {
        user_id: wisher, type: "WISHLIST", link_path: `/books/${bookId}`,
        content: "「달빛 서점의 고양이」 회원 중고(상)가 9,000원에 올라왔습니다.",
      },
    ]);
  });
});

describe("판매 상품 관리 (FR-MK-02)", () => {
  it("내 상품만 최근 순서로 보여주고 거래 상태를 알려준다", async () => {
    const book = await addBook("책");
    const add = (status: string, changes: object = {}) => addMemberBook(book, { seller_id: me, status, ...changes });
    await addMemberBook(book);
    await add("DELETED");
    await add("ON_SALE");
    await add("HIDDEN", { hidden_reason: "책이 아님" });
    await add("HELD");
    const sold: [string, string, string][] = [
      ["ORDERED", "READY", "READY"],
      ["ORDERED", "SHIPPING", "SHIPPING"],
      ["ORDERED", "DELIVERED", "DELIVERED"],
      ["CONFIRMED", "DELIVERED", "CONFIRMED"],
      ["DISPUTED", "DELIVERED", "DISPUTED"],
      ["REFUNDED", "DELIVERED", "CANCELED"],
      ["CANCELED", "CANCELED", "CANCELED"],
    ];
    for (const [item, delivery] of sold) await order(await add("SOLD"), { item, delivery });
    const { products, total } = await mine();
    expect(total).toBe(10);
    expect(products.map((product: { status: string }) => product.status).reverse()).toEqual([
      "ON_SALE", "HIDDEN", "HELD", ...sold.map(([, , status]) => status),
    ]);
    expect(products.at(-2).hiddenReason).toBe("책이 아님");
  });

  it("취소됐다가 다시 판매 중이 된 상품은 판매 중으로 보여준다", async () => {
    const id = await addMemberBook(await addBook("책"), { seller_id: me });
    await order(id, { item: "CANCELED", delivery: "CANCELED" });
    expect((await mine()).products[0].status).toBe("ON_SALE");
    await pool.query("UPDATE products SET status = 'SOLD' WHERE id = ?", [id]);
    await order(id);
    expect((await mine()).products[0].status).toBe("READY");
  });

  it("20개씩 나눠 보여준다", async () => {
    const book = await addBook("책");
    for (let i = 0; i < 21; i++) await addMemberBook(book, { seller_id: me });
    expect((await mine()).products).toHaveLength(20);
    expect((await get("/api/member-products?page=2")).body).toMatchObject({ total: 21, page: 2, products: [{}] });
  });

  it("판매 중인 상품을 고치고, 뺀 사진은 지운다", async () => {
    const { id } = (await sell({ images: [jpg, jpg] })).body;
    const before = (await get(`/api/member-products/${id}`)).body;
    expect(before).toMatchObject({ listPrice: 16800, price: 9000, status: "ON_SALE" });
    const fields = { grade: "FAIR", description: "줄\r\n바꿈", price: "16800", shippingFee: "0" };
    expect((await edit(id, { fields, keep: [before.imageUrls[1]], images: [jpg] })).status).toBe(204);
    const after = (await get(`/api/member-products/${id}`)).body;
    expect(after).toMatchObject({ grade: "FAIR", description: "줄\n바꿈", price: 16800, shippingFee: 0 });
    expect(after.imageUrls).toHaveLength(2);
    expect(after.imageUrls[0]).toBe(before.imageUrls[1]);
    expect(files()).toHaveLength(2);
    expect((await request(app).get(before.imageUrls[0])).status).toBe(404);
  });

  it("사진 5장을 모두 남기고 다른 값만 고칠 수 있다", async () => {
    const { id } = (await sell({ images: Array(5).fill(jpg) })).body;
    const { imageUrls } = (await get(`/api/member-products/${id}`)).body;
    const fields = { price: "5000", ownerNote: "즐겁게 읽었어요.", acceptsOffers: "true" };
    expect((await edit(id, { fields, keep: imageUrls })).status).toBe(204);
    expect((await get(`/api/member-products/${id}`)).body).toMatchObject({ price: 5000, imageUrls });
  });

  it("고칠 때도 등록과 같은 규칙으로 검사하고, 실패하면 그대로 둔다", async () => {
    const { id } = (await sell()).body;
    const before = (await get(`/api/member-products/${id}`)).body;
    const [url] = before.imageUrls;
    expect((await edit(id)).body.code).toBe("IMAGE_REQUIRED");
    expect((await edit(id, { keep: [url], images: Array(5).fill(jpg) })).body.code).toBe("INVALID_IMAGE");
    expect((await edit(id, { keep: [url], fields: { price: "16900" } })).body.code).toBe("PRICE_OUT_OF_RANGE");
    expect((await edit(id, { keep: [url], fields: { price: "9001" } })).body.code).toBe("INVALID_INPUT");
    expect((await edit(id, { keep: ["/api/product-images/other.jpg"], images: [jpg] })).body.code).toBe("IMAGE_CHANGED");
    expect((await get(`/api/member-products/${id}`)).body).toEqual(before);
    expect(files()).toHaveLength(1);
  });

  it("판매 제한 중에도 이미 판매 중인 상품은 고칠 수 있다", async () => {
    const { id } = (await sell()).body;
    await pool.query("UPDATE users SET sell_restricted_until = NOW() + INTERVAL 1 DAY WHERE id = ?", [me]);
    expect((await edit(id, { images: [jpg] })).status).toBe(204);
  });

  it.each(["HELD", "SOLD"])("결제가 시작된 상품(%s)은 고치거나 삭제할 수 없다", async (status) => {
    const { id } = (await sell()).body;
    await pool.query("UPDATE products SET status = ? WHERE id = ?", [status, id]);
    for (const res of [await edit(id, { images: [jpg] }), await remove(id), await get(`/api/member-products/${id}`)]) {
      expect(res.status).toBe(409);
      expect(res.body.code).toBe("PRODUCT_IN_TRADE");
    }
    expect(files()).toHaveLength(1);
  });

  it("관리자가 숨긴 상품은 삭제만 할 수 있다", async () => {
    const { id } = (await sell()).body;
    await pool.query("UPDATE products SET status = 'HIDDEN', hidden_reason = '사유' WHERE id = ?", [id]);
    expect((await edit(id, { images: [jpg] })).body.code).toBe("PRODUCT_HIDDEN");
    expect((await remove(id)).status).toBe(204);
  });

  it("삭제하면 목록과 사진이 사라지고, 담아 둔 회원에게는 판매 완료로 보인다", async () => {
    const { id, bookId } = (await sell()).body;
    const [, buyer] = await join("산회원");
    expect((await request(app).post("/api/cart-items").set("Cookie", buyer).send({ productId: id, quantity: 1 })).status).toBeLessThan(300);
    expect((await remove(id)).status).toBe(204);
    expect(files()).toEqual([]);
    expect((await mine()).products).toEqual([]);
    expect((await request(app).get(`/api/books/${bookId}`)).body.memberProducts).toEqual([]);
    expect(JSON.stringify((await get("/api/cart-items", buyer)).body)).toContain('"status":"SOLD"');
    expect((await remove(id)).status).toBe(404);
  });

  it("다른 회원의 상품은 보거나 고치거나 삭제할 수 없다", async () => {
    const { id } = (await sell()).body;
    const [, other] = await join("다른회원");
    for (const res of [await get(`/api/member-products/${id}`, other), await edit(id, { images: [jpg] }, other), await remove(id, other)]) {
      expect(res.status).toBe(404);
    }
    expect((await mine(other)).total).toBe(0);
    expect((await mine()).total).toBe(1);
  });
});

describe("최근 거래가 (FR-MK-14)", () => {
  const trades = async () => (await get(`/api/recent-trades?isbn=${ISBN}`)).body;

  it("등급마다 평균과 최근 5건만 보여주고 회원 정보는 보내지 않는다", async () => {
    const book = await addBook("책", { isbn: ISBN });
    const good = await addMemberBook(book, { status: "SOLD" });
    for (let i = 1; i <= 6; i++) await order(good, { item: "CONFIRMED", price: i * 1000, ago: `${i} DAY` });
    // 실제 판매 금액은 묶음 할인을 뺀 금액이다.
    const best = await addMemberBook(book, { status: "SOLD", grade: "BEST" });
    await order(best, { item: "CONFIRMED", price: 10000, discount: 500 });
    const { grades } = await trades();
    expect(grades.map((g: { grade: string }) => g.grade)).toEqual(["BEST", "GOOD"]);
    expect(grades[0]).toEqual({ grade: "BEST", averagePrice: 9500, count: 1, trades: [{ price: 9500, completedAt: expect.any(String) }] });
    expect(grades[1]).toMatchObject({ averagePrice: 3500, count: 6 });
    expect(grades[1].trades.map((t: { price: number }) => t.price)).toEqual([1000, 2000, 3000, 4000, 5000]);
  });

  it("6개월이 지났거나, 끝나지 않았거나, 회원 중고가 아닌 거래는 세지 않는다", async () => {
    const book = await addBook("책", { isbn: ISBN });
    const member = await addMemberBook(book, { status: "SOLD" });
    await order(member, { item: "CONFIRMED", price: 7000, ago: "6 MONTH - INTERVAL 1 MINUTE" });
    await order(member, { item: "CONFIRMED", price: 8000, ago: "6 MONTH + INTERVAL 1 DAY" });
    await order(member, { delivery: "DELIVERED" });
    await order(member, { item: "REFUNDED" });
    await order(await addBuybackBook(book), { item: "CONFIRMED" });
    await order(await addMemberBook(await addBook("다른 책")), { item: "CONFIRMED" });
    expect((await trades()).grades).toMatchObject([{ grade: "GOOD", count: 1, averagePrice: 8000 }]);
  });

  it("거래가 없으면 새 책 판매가를 알려주고, 새 책도 없으면 null이다", async () => {
    expect(await trades()).toEqual({ grades: [], newPrice: null });
    await addNew(await addBook("책", { isbn: ISBN }));
    expect(await trades()).toEqual({ grades: [], newPrice: 18000 });
  });
});

describe("팔 도서 찾기", () => {
  const lookUp = async (query: string) => get(`/api/book-lookups?${new URLSearchParams({ query })}`);

  it("ISBN은 하이픈이 있어도 찾고, 저장된 도서를 먼저 쓴다", async () => {
    expect((await lookUp("978-89-000-0001-5")).body.books).toMatchObject([{ isbn: ISBN, title: "달빛 서점의 고양이" }]);
    await addBook("저장된 제목", { isbn: ISBN, description: "소개" });
    const { books } = (await lookUp(ISBN)).body;
    expect(books).toEqual([
      { isbn: ISBN, title: "저장된 제목", author: "저자", publisher: "출판사", publishedDate: "2024-01-01", listPrice: 20000, coverUrl: null },
    ]);
    expect((await lookUp("9788900000008")).body.code).toBe("BOOK_INFO_NOT_FOUND");
  });

  it("지금 파는 상품이 없는 도서도 제목과 저자로 찾는다", async () => {
    await addBook("느리게 걷는 연습", { author: "문가람" });
    await addBook("다른 책");
    expect((await lookUp("느리게 문가람")).body.books).toMatchObject([{ title: "느리게 걷는 연습" }]);
    expect((await lookUp("%")).body.books).toEqual([]);
    expect((await lookUp(" ")).body.code).toBe("INVALID_INPUT");
  });
});

it("로그인하지 않으면 판매 기능을 쓸 수 없다", async () => {
  const who = "session=wrong";
  const results = [
    await sell({}, who), await edit(1, {}, who), await remove(1, who), await get("/api/member-products", who),
    await get("/api/member-products/1", who), await get("/api/member-products/seller-status", who),
    await get("/api/book-lookups?query=a", who), await get(`/api/recent-trades?isbn=${ISBN}`, who),
  ];
  expect(results.map((res) => res.status)).toEqual(results.map(() => 401));
});
