import bcrypt from "bcrypt";
import type { RowDataPacket } from "mysql2";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.ts";
import { pool, withTransaction } from "../src/db.ts";
import { insertUser } from "../src/modules/users/users.repository.ts";
import { addBook, addBuybackBook, addMemberBook, addNew, insert, resetDb } from "./book-fixtures.ts";

const password = "Test1234!";
const passwordHash = await bcrypt.hash(password, 4);

let count = 0;
let seller: number;
let sellerCookie: string;
let me: number;
let cookie: string;
let adminId: number;
let admin: string;
let book: number;

const rows = async (sql: string, values: unknown[] = []) => (await pool.query<RowDataPacket[]>(sql, values))[0];
const get = (path: string, who = admin) => request(app).get(path).set("Cookie", who);
const post = (path: string, who: string, body: object = {}) => request(app).post(path).set("Cookie", who).send(body);
const productOf = async (id: number) =>
  (await rows("SELECT status, hidden_reason AS hiddenReason FROM products WHERE id = ?", [id]))[0];
const reportsOf = (id: number) =>
  rows("SELECT status, handled_by AS handledBy, handled_at IS NOT NULL AS handled FROM product_reports WHERE product_id = ? ORDER BY id", [id]);
const notices = () => rows("SELECT user_id AS userId, title, content, link_path AS linkPath FROM notifications ORDER BY id");

async function join(role: "USER" | "ADMIN" = "USER"): Promise<[number, string]> {
  const n = ++count;
  const email = `report${n}@example.com`;
  const id = await withTransaction((conn) =>
    insertUser(conn, {
      email, passwordHash, name: "김회원", nickname: `신고${n}`, phone: `0107${String(n).padStart(7, "0")}`,
      birthDate: "2000-01-02", role, pointBalance: 0,
    }),
  );
  const res = await request(app).post("/api/auth/login").send({ email, password });
  return [id, res.headers["set-cookie"]![0]!.split(";")[0]!];
}

const mine = (changes: object = {}) => addMemberBook(book, { seller_id: seller, ...changes });
const report = (id: number, who = cookie, body: object = {}) =>
  post(`/api/products/${id}/reports`, who, { reason: "NOT_BOOK", detail: "책이 아니라 문구입니다.", ...body });
const act = (id: number, action: "hide" | "unhide" | "dismiss-reports", body: object = {}, who = admin) =>
  post(`/api/admin/member-products/${id}/${action}`, who, body);
const hide = (id: number, reason = "책이 아닌 상품입니다.") => act(id, "hide", { reason });
const reported = async (page = 1) => (await get(`/api/admin/reported-products?page=${page}`)).body;

beforeEach(async () => {
  await resetDb();
  [seller, sellerCookie] = await join();
  [me, cookie] = await join();
  [adminId, admin] = await join("ADMIN");
  book = await addBook("달빛 서점");
});

afterAll(() => pool.end());

describe("판매 글 신고 (FR-MK-12)", () => {
  it("신고를 접수하고 판매 회원에게는 알리지 않는다", async () => {
    const id = await mine();
    const res = await report(id, cookie, { detail: "  문구입니다.  " });
    expect(res.status).toBe(201);
    expect(await rows("SELECT product_id, reporter_id, reason, detail, status FROM product_reports")).toEqual([
      { product_id: id, reporter_id: me, reason: "NOT_BOOK", detail: "문구입니다.", status: "WAITING" },
    ]);
    expect(await notices()).toEqual([]);
    // 신고만으로는 상품이 내려가지 않는다.
    expect((await productOf(id))?.status).toBe("ON_SALE");
    expect(JSON.stringify((await get("/api/member-products", sellerCookie)).body)).not.toMatch(/report|문구/);
  });

  it("같은 상품은 한 번만 신고할 수 있고, 처리한 뒤에도 마찬가지다", async () => {
    const id = await mine();
    const results = await Promise.all([report(id), report(id)]);
    expect(results.map((res) => res.status).sort()).toEqual([201, 409]);
    expect((await report(id)).body).toEqual({ code: "ALREADY_REPORTED", message: "이미 신고한 상품입니다." });
    await act(id, "dismiss-reports");
    expect((await report(id)).body.code).toBe("ALREADY_REPORTED");
    expect(await reportsOf(id)).toHaveLength(1);
    expect((await report(await mine())).status).toBe(201);
  });

  it("내 상품은 신고할 수 없다", async () => {
    expect((await report(await mine(), sellerCookie)).body.code).toBe("OWN_PRODUCT");
  });

  it("판매 중인 상품만 신고할 수 있다", async () => {
    for (const changes of [
      { status: "HELD", held_by: me, held_until: new Date(Date.now() + 60_000) },
      { status: "SOLD" },
      { status: "HIDDEN", hidden_reason: "사유" },
      { status: "DELETED" },
    ]) {
      const res = await report(await mine(changes));
      expect([res.status, res.body.code]).toEqual([409, "NOT_ON_SALE"]);
    }
  });

  it("회원 중고가 아니거나 없는 상품은 신고할 수 없다", async () => {
    for (const id of [await addNew(book), await addBuybackBook(book), 999999]) {
      expect((await report(id)).body.code).toBe("PRODUCT_NOT_FOUND");
    }
  });

  it("사유와 300자까지의 상세 내용이 필요하다", async () => {
    const id = await mine();
    for (const body of [{ reason: undefined }, { reason: "SPAM" }, { detail: undefined }, { detail: "  " }, { detail: "가".repeat(301) }]) {
      expect((await report(id, cookie, body)).body.code).toBe("INVALID_INPUT");
    }
    expect((await report(id, cookie, { reason: "ETC", detail: "가".repeat(300) })).status).toBe(201);
  });
});

describe("관리자 신고 목록 (FR-MK-13)", () => {
  it("처리할 신고를 상품마다 묶어 많이 신고된 상품부터 보여준다", async () => {
    const [, other] = await join();
    const [first, many, dismissed, deleted] = [await mine(), await mine({ price: 5000 }), await mine(), await mine()];
    for (const id of [first, many, dismissed, deleted]) await report(id);
    await report(many, other);
    await pool.query("UPDATE product_reports SET created_at = NOW() - INTERVAL 1 DAY WHERE product_id = ?", [first]);
    await act(dismissed, "dismiss-reports");
    await pool.query("UPDATE products SET status = 'DELETED' WHERE id = ?", [deleted]);

    const list = await reported();
    expect(list).toMatchObject({ total: 2, page: 1, pageSize: 20 });
    expect(list.products[0]).toEqual({
      id: many, bookId: book, title: "달빛 서점", coverUrl: null, grade: "GOOD", price: 5000, status: "ON_SALE",
      sellerId: seller, sellerNickname: expect.any(String), reportCount: 2, firstReportedAt: expect.any(String),
    });
    expect(list.products[1]).toMatchObject({ id: first, reportCount: 1 });
    expect((await reported(2)).products).toEqual([]);
  });

  it("신고 횟수가 같으면 먼저 신고된 상품부터 보여준다", async () => {
    const [late, early] = [await mine(), await mine()];
    for (const id of [late, early]) await report(id);
    await pool.query("UPDATE product_reports SET created_at = NOW() - INTERVAL 1 DAY WHERE product_id = ?", [early]);
    expect((await reported()).products.map((row: { id: number }) => row.id)).toEqual([early, late]);
  });

  it("상품 내용과 신고 내용을 함께 보여준다", async () => {
    const id = await mine({ description: "깨끗해요", image_urls: JSON.stringify(["/api/product-images/a.jpg"]) });
    await report(id);
    const { body } = await get(`/api/admin/member-products/${id}`);
    expect(body).toMatchObject({
      id, description: "깨끗해요", imageUrls: ["/api/product-images/a.jpg"], shippingFee: 3000, status: "ON_SALE", hiddenReason: null,
    });
    expect(body.reports).toEqual([
      {
        id: expect.any(Number), reason: "NOT_BOOK", detail: "책이 아니라 문구입니다.", status: "WAITING",
        reporterNickname: expect.stringMatching(/^신고/), createdAt: expect.any(String), handledAt: null,
      },
    ]);
    // 신고가 없는 상품도 확인할 수 있다.
    expect((await get(`/api/admin/member-products/${await mine()}`)).body.reports).toEqual([]);
    expect((await get(`/api/admin/member-products/${await addNew(book)}`)).status).toBe(404);
  });

  it("문제 없음으로 처리하면 상품은 그대로 두고 신고만 끝낸다", async () => {
    const id = await mine();
    await report(id);
    expect((await act(id, "dismiss-reports")).status).toBe(204);
    expect(await reportsOf(id)).toEqual([{ status: "DISMISSED", handledBy: adminId, handled: 1 }]);
    expect((await productOf(id))?.status).toBe("ON_SALE");
    expect((await reported()).total).toBe(0);
    expect(await notices()).toEqual([]);
    const again = await act(id, "dismiss-reports");
    expect([again.status, again.body.code]).toEqual([409, "NO_WAITING_REPORT"]);
  });
});

describe("판매 글 숨김 (FR-MK-13)", () => {
  it("숨기면 신고를 처리하고 판매 회원에게 사유를 알린다", async () => {
    const id = await mine();
    await report(id);
    expect((await hide(id)).status).toBe(204);
    expect(await productOf(id)).toEqual({ status: "HIDDEN", hiddenReason: "책이 아닌 상품입니다." });
    expect(await reportsOf(id)).toEqual([{ status: "HIDDEN", handledBy: adminId, handled: 1 }]);
    expect(await notices()).toEqual([
      { userId: seller, title: "판매 상품 숨김", content: "'달빛 서점' 상품을 숨겼습니다. 사유: 책이 아닌 상품입니다.", linkPath: "/my-shop" },
    ]);
    expect((await get("/api/admin/hidden-products")).body).toMatchObject({
      total: 1, products: [{ id, hiddenReason: "책이 아닌 상품입니다." }],
    });
  });

  it("신고가 없어도 숨길 수 있고, 제목과 사유가 길어도 알림을 보낸다", async () => {
    const id = await addMemberBook(await addBook("가".repeat(200)), { seller_id: seller });
    expect((await hide(id, "나".repeat(200))).status).toBe(204);
    expect((await notices())[0]?.content).toContain("나".repeat(200));
  });

  it("숨김 사유는 1자부터 200자까지 입력해야 한다", async () => {
    const id = await mine();
    for (const reason of [undefined, " ", "가".repeat(201)]) {
      expect((await act(id, "hide", { reason })).body.code).toBe("INVALID_INPUT");
    }
    expect((await productOf(id))?.status).toBe("ON_SALE");
  });

  it("숨긴 상품은 검색, 도서 상세, 메인, 판매자 페이지에 나오지 않고 장바구니에는 판매 중지로 나온다", async () => {
    const id = await mine();
    expect((await post("/api/cart-items", cookie, { productId: id, quantity: 1 })).ok).toBe(true);
    const seen = async () => {
      const [search, detail, main, page] = [
        await get("/api/books?query=달빛"), await get(`/api/books/${book}`), await get("/api/books/featured"), await get(`/api/sellers/${seller}`),
      ];
      expect([search.status, detail.status, main.status, page.status]).toEqual([200, 200, 200, 200]);
      return [search.body.total, detail.body.memberProducts.length, main.body.usedBooks.length, page.body.total];
    };
    expect(await seen()).toEqual([1, 1, 1, 1]);
    await hide(id);
    expect(await seen()).toEqual([0, 0, 0, 0]);
    expect((await get("/api/cart-items", cookie)).body.groups[0].items[0]).toMatchObject({ productId: id, status: "STOPPED" });
    await act(id, "unhide");
    expect(await seen()).toEqual([1, 1, 1, 1]);
  });

  it("결제 대기부터는 숨길 수 없고 신고도 그대로 남는다", async () => {
    for (const changes of [
      { status: "HELD", held_by: me, held_until: new Date(Date.now() + 60_000) },
      { status: "SOLD" },
      { status: "DELETED" },
      { status: "HIDDEN", hidden_reason: "먼저 숨긴 사유" },
    ]) {
      const id = await mine(changes);
      await insert("product_reports", { product_id: id, reporter_id: me, reason: "ETC", detail: "내용" });
      const res = await hide(id);
      expect([res.status, res.body.code]).toEqual([409, "NOT_ON_SALE"]);
      expect((await productOf(id))?.status).toBe(changes.status);
      expect(await reportsOf(id)).toMatchObject([{ status: "WAITING" }]);
    }
    expect((await hide(await addNew(book))).status).toBe(404);
    expect(await notices()).toEqual([]);
  });

  it("판매 회원은 숨긴 상품을 수정하거나 되돌릴 수 없고 삭제만 할 수 있다", async () => {
    const id = await mine();
    await hide(id);
    expect((await get(`/api/member-products/${id}`, sellerCookie)).body.code).toBe("PRODUCT_HIDDEN");
    expect((await act(id, "unhide", {}, sellerCookie)).status).toBe(403);
    expect((await request(app).delete(`/api/member-products/${id}`).set("Cookie", sellerCookie).send({})).status).toBe(204);
    // 삭제한 상품은 관리자도 되돌릴 수 없다.
    expect((await act(id, "unhide")).body.code).toBe("NOT_HIDDEN");
    expect((await productOf(id))?.status).toBe("DELETED");
  });

  it("관리자가 숨김을 해제하면 다시 판매한다", async () => {
    const id = await mine();
    await hide(id);
    expect((await act(id, "unhide")).status).toBe(204);
    expect(await productOf(id)).toEqual({ status: "ON_SALE", hiddenReason: null });
    expect((await act(id, "unhide")).body.code).toBe("NOT_HIDDEN");
    expect((await get("/api/admin/hidden-products")).body.total).toBe(0);
  });
});

it("로그인한 회원만 신고하고, 관리자만 목록을 보고 처리한다", async () => {
  const id = await mine();
  expect((await report(id, "session=wrong")).status).toBe(401);
  const paths = ["reported-products", "hidden-products", `member-products/${id}`];
  for (const path of paths) expect((await get(`/api/admin/${path}`, cookie)).status).toBe(403);
  for (const action of ["hide", "unhide", "dismiss-reports"] as const) {
    expect((await act(id, action, { reason: "사유" }, cookie)).status).toBe(403);
  }
});
