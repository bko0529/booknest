import { existsSync, readdirSync, rmSync } from "node:fs";
import bcrypt from "bcrypt";
import type { RowDataPacket } from "mysql2";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.ts";
import { pool, withTransaction } from "../src/db.ts";
import { insertUser } from "../src/modules/users/users.repository.ts";
import { uploadFolder } from "../src/uploads.ts";
import { addBook, addMemberBook, addNew, insert, resetDb } from "./book-fixtures.ts";

const password = "Test1234!";
const passwordHash = await bcrypt.hash(password, 4);
const folder = uploadFolder("inquiries");
const saved = () => (existsSync(folder) ? readdirSync(folder) : []);
const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(100, 1)]);

let count = 0;
let me: number;
let cookie: string;
let other: number;
let otherCookie: string;
let adminId: number;
let admin: string;

const rows = async (sql: string, values: unknown[] = []) => (await pool.query<RowDataPacket[]>(sql, values))[0];
const get = (path: string, who = cookie) => request(app).get(path).set("Cookie", who);
const remove = (path: string, who = cookie) => request(app).delete(path).set("Cookie", who).send({});
const post = (path: string, body: object, who = admin) => request(app).post(path).set("Cookie", who).send(body);

type Input = {
  category?: string; title?: string; content?: string; orderItemId?: number; buybackRequestId?: number;
  images?: Buffer[]; keep?: string[];
};
function send(method: "post" | "put", path: string, { images = [], keep = [], ...input }: Input, who: string) {
  const form = request(app)[method](path).set("Cookie", who);
  const fields = { category: "ETC", title: "문의합니다", content: "내용입니다.", ...input };
  for (const [name, value] of Object.entries(fields)) form.field(name, String(value));
  for (const url of keep) form.field("keepImageUrls", url);
  images.forEach((image, i) => form.attach("images", image, `${i}.jpg`));
  return form;
}
const ask = (input: Input = {}, who = cookie) => send("post", "/api/inquiries", input, who);
const edit = (id: number, input: Input = {}, who = cookie) => send("put", `/api/inquiries/${id}`, input, who);
const answer = (id: number, text: unknown = "답변입니다.", who = admin) => post(`/api/admin/inquiries/${id}/answer`, { answer: text }, who);
const detail = async (id: number) => (await get(`/api/inquiries/${id}`)).body;

async function join(role: "USER" | "ADMIN" = "USER"): Promise<[number, string]> {
  const n = ++count;
  const email = `support${n}@example.com`;
  const id = await withTransaction((conn) =>
    insertUser(conn, {
      email, passwordHash, name: "김회원", nickname: `문의${n}`, phone: `0104${String(n).padStart(7, "0")}`,
      birthDate: "2000-01-02", role, pointBalance: 0,
    }),
  );
  const res = await request(app).post("/api/auth/login").send({ email, password });
  return [id, res.headers["set-cookie"]![0]!.split(";")[0]!];
}

async function buy(userId: number, productId: number, status = "PAID"): Promise<number> {
  const order = await insert("orders", {
    order_no: `S${++count}`, user_id: userId, status, items_amount: 1000, pay_amount: 1000,
    recipient: "김수령", recipient_phone: "01012345678", zipcode: "00101", address: "주소", expires_at: new Date(),
  });
  const delivery = await insert("deliveries", { order_id: order });
  return insert("order_items", { order_id: order, delivery_id: delivery, product_id: productId, quantity: 1, unit_price: 1000 });
}
async function applyBuyback(userId: number): Promise<number> {
  const id = await insert("buyback_requests", {
    request_no: `S${++count}`, user_id: userId, payout_method: "POINT", pickup_address: "주소",
  });
  await insert("buyback_items", {
    request_id: id, book_id: await addBook("팔 책"), requested_grade: "BEST", expected_price: 10000, grade_prices: "{}",
  });
  return id;
}

beforeEach(async () => {
  await resetDb();
  rmSync(folder, { recursive: true, force: true });
  [me, cookie] = await join();
  [other, otherCookie] = await join();
  [adminId, admin] = await join("ADMIN");
});
afterAll(() => pool.end());

describe("자주 묻는 질문 (FR-CS-01)", () => {
  const faq = (changes: object = {}) => ({ category: "ORDER", question: "배송은 얼마나 걸리나요?", answer: "보통 이틀 걸립니다.", ...changes });

  it("로그인하지 않아도 유형 순서대로 볼 수 있다", async () => {
    await post("/api/admin/faqs", faq({ category: "ETC", question: "기타 질문" }));
    const { body } = await post("/api/admin/faqs", faq());
    const list = (await request(app).get("/api/faqs")).body.faqs;
    expect(list).toMatchObject([{ id: body.id, ...faq() }, { category: "ETC", question: "기타 질문" }]);
  });

  it("관리자가 수정하고 삭제한다", async () => {
    const { id } = (await post("/api/admin/faqs", faq())).body;
    const put = (target: number, body: object, who = admin) => request(app).put(`/api/admin/faqs/${target}`).set("Cookie", who).send(body);
    expect((await put(id, faq({ answer: "하루 걸립니다." }))).status).toBe(204);
    // 바뀐 내용이 없어도 성공한다.
    expect((await put(id, faq({ answer: "하루 걸립니다." }))).status).toBe(204);
    expect((await request(app).get("/api/faqs")).body.faqs[0].answer).toBe("하루 걸립니다.");
    expect((await put(999999, faq())).status).toBe(404);
    expect((await put(id, faq(), cookie)).status).toBe(403);
    expect((await remove(`/api/admin/faqs/${id}`, cookie)).status).toBe(403);
    expect((await remove(`/api/admin/faqs/${id}`, admin)).status).toBe(204);
    expect((await remove(`/api/admin/faqs/${id}`, admin)).status).toBe(404);
  });

  it("빈 값과 없는 유형, 너무 긴 질문은 거절한다", async () => {
    for (const wrong of [{ category: "NONE" }, { question: " " }, { answer: "" }, { question: "가".repeat(201) }]) {
      expect((await post("/api/admin/faqs", faq(wrong))).body.code).toBe("INVALID_INPUT");
    }
    expect((await post("/api/admin/faqs", faq({ question: "가".repeat(200) }))).status).toBe(201);
    expect((await post("/api/admin/faqs", faq(), cookie)).status).toBe(403);
  });
});

describe("문의 등록 (FR-CS-02)", () => {
  it("사진과 함께 등록하면 답변 대기가 되고, 사진은 본인과 관리자만 본다", async () => {
    const res = await ask({ images: [jpg, jpg, jpg] });
    expect(res.status).toBe(201);
    const inquiry = await detail(res.body.id);
    expect(inquiry).toMatchObject({ category: "ETC", title: "문의합니다", content: "내용입니다.", status: "WAITING", answer: null, target: null });
    expect(inquiry).not.toHaveProperty("userId");
    expect(inquiry.imageUrls).toHaveLength(3);
    const [url] = inquiry.imageUrls;
    expect((await get(url)).status).toBe(200);
    expect((await get(url, admin)).status).toBe(200);
    expect((await get(url, otherCookie)).status).toBe(404);
    expect((await request(app).get(url)).status).toBe(401);
  });

  it("제목과 내용을 입력하지 않으면 해당 항목을 안내한다", async () => {
    expect((await ask({ title: "  " })).body.message).toBe("제목을 입력해 주세요.");
    expect((await ask({ content: "" })).body.message).toBe("내용을 입력해 주세요.");
    expect((await ask({ category: "" })).body.message).toBe("문의 유형을 선택해 주세요.");
    expect((await ask({ content: "가".repeat(1001) })).body.code).toBe("INVALID_INPUT");
    expect((await ask({ content: "가".repeat(1000), title: "가".repeat(100) })).status).toBe(201);
    expect((await ask({ images: [jpg, jpg, jpg, jpg] })).body.code).toBe("INVALID_IMAGE");
    expect((await request(app).post("/api/inquiries")).status).toBe(401);
    expect(saved()).toEqual([]);
  });

  it("유형에 맞는 내 내역만 첨부한다", async () => {
    const book = await addBook("첨부할 책");
    const bought = await buy(me, await addNew(book));
    const sold = await buy(other, await addMemberBook(book, { seller_id: me }));
    const boughtUsed = await buy(me, await addMemberBook(book, { seller_id: other }));
    const others = await buy(other, await addMemberBook(book, { seller_id: adminId }));
    const pending = await buy(me, await addMemberBook(book, { seller_id: other }), "PENDING");
    const [mine, theirs] = [await applyBuyback(me), await applyBuyback(other)];

    const cases: [Input, boolean][] = [
      [{ category: "ORDER", orderItemId: bought }, true],
      [{ category: "RETURN", orderItemId: boughtUsed }, true],
      [{ category: "MEMBER_TRADE", orderItemId: boughtUsed }, true],
      [{ category: "MEMBER_TRADE", orderItemId: sold }, true],
      [{ category: "BUYBACK", buybackRequestId: mine }, true],
      [{ category: "ORDER", orderItemId: sold }, false],
      [{ category: "MEMBER_TRADE", orderItemId: bought }, false],
      [{ category: "MEMBER_TRADE", orderItemId: others }, false],
      [{ category: "ORDER", orderItemId: pending }, false],
      [{ category: "ETC", orderItemId: bought }, false],
      [{ category: "BUYBACK", buybackRequestId: theirs }, false],
      [{ category: "ORDER", buybackRequestId: mine }, false],
      [{ category: "BUYBACK", orderItemId: bought, buybackRequestId: mine }, false],
    ];
    for (const [input, ok] of cases) {
      const res = await ask(input);
      expect([input, res.status]).toEqual([input, ok ? 201 : 400]);
      if (!ok) expect(res.body.code).toBe("INVALID_TARGET");
    }

    const { body } = await get("/api/inquiry-targets");
    expect(body.orderItems.map((item: { id: number; bought: boolean; memberTrade: boolean }) => [item.id, item.bought, item.memberTrade])).toEqual([
      [boughtUsed, true, true], [sold, false, true], [bought, true, false],
    ]);
    expect(body.buybacks).toMatchObject([{ id: mine, title: "팔 책" }]);
  });

  it("첨부한 내역을 문의에서 보여준다", async () => {
    const item = await buy(me, await addNew(await addBook("받은 책")));
    const buyback = await applyBuyback(me);
    const one = (await ask({ category: "ORDER", orderItemId: item })).body.id;
    const two = (await ask({ category: "BUYBACK", buybackRequestId: buyback })).body.id;
    expect((await detail(one)).target).toMatchObject({ kind: "ORDER_ITEM", id: item, title: "받은 책", bought: true });
    expect((await detail(two)).target).toMatchObject({ kind: "BUYBACK", id: buyback, title: "팔 책" });
  });
});

describe("내 문의 (FR-CS-03)", () => {
  it("내 문의만 최근 순서로 보여준다", async () => {
    const first = (await ask({ title: "첫 문의" })).body.id;
    const second = (await ask({ title: "둘째 문의" })).body.id;
    const theirs = (await ask({}, otherCookie)).body.id;
    const { body } = await get("/api/inquiries");
    expect(body).toMatchObject({ total: 2, page: 1, inquiries: [{ id: second, status: "WAITING" }, { id: first }] });
    for (const res of [await get(`/api/inquiries/${theirs}`), await edit(theirs), await remove(`/api/inquiries/${theirs}`)]) {
      expect(res.status).toBe(404);
    }
  });

  it("답변 대기일 때 수정하고, 뺀 사진은 지운다", async () => {
    const { id } = (await ask({ images: [jpg, jpg] })).body;
    const [keep] = (await detail(id)).imageUrls;
    expect((await edit(id, { category: "ACCOUNT", title: "고친 제목", keep: [keep], images: [jpg] })).status).toBe(204);
    const inquiry = await detail(id);
    expect(inquiry).toMatchObject({ category: "ACCOUNT", title: "고친 제목" });
    expect(inquiry.imageUrls).toHaveLength(2);
    expect(inquiry.imageUrls[0]).toBe(keep);
    expect(saved()).toHaveLength(2);
    expect((await edit(id, { keep: ["/api/inquiry-images/x.jpg"], images: [jpg] })).body.code).toBe("IMAGE_CHANGED");
    expect((await edit(id, { keep: inquiry.imageUrls, images: [jpg, jpg] })).body.code).toBe("INVALID_IMAGE");
    expect(saved()).toHaveLength(2);
  });

  it("삭제하면 사진도 지운다", async () => {
    const { id } = (await ask({ images: [jpg] })).body;
    expect((await remove(`/api/inquiries/${id}`)).status).toBe(204);
    expect((await get(`/api/inquiries/${id}`)).status).toBe(404);
    expect(saved()).toEqual([]);
  });

  it("답변 완료된 문의는 볼 수만 있고 수정하거나 삭제할 수 없다", async () => {
    const { id } = (await ask({ images: [jpg] })).body;
    await answer(id);
    expect((await edit(id, { images: [jpg] })).body.code).toBe("ALREADY_ANSWERED");
    expect((await remove(`/api/inquiries/${id}`)).body.code).toBe("ALREADY_ANSWERED");
    expect(await detail(id)).toMatchObject({ status: "ANSWERED", answer: "답변입니다.", title: "문의합니다" });
    expect(saved()).toHaveLength(1);
  });
});

describe("문의 관리 (FR-CS-04, FR-CS-05)", () => {
  it("유형과 상태로 걸러 오래된 것부터 보여준다", async () => {
    const ids: number[] = [];
    for (const category of ["ETC", "ACCOUNT", "ETC"]) ids.push((await ask({ category })).body.id);
    await pool.query("UPDATE inquiries SET created_at = NOW() - INTERVAL 1 DAY WHERE id = ?", [ids[2]]);
    await answer(ids[0]!);
    const list = async (query: string) =>
      (await get(`/api/admin/inquiries?${query}`, admin)).body.inquiries.map((inquiry: { id: number }) => inquiry.id);
    expect(await list("")).toEqual([ids[2], ids[0], ids[1]]);
    expect(await list("status=WAITING")).toEqual([ids[2], ids[1]]);
    expect(await list("category=ETC")).toEqual([ids[2], ids[0]]);
    expect(await list("category=ETC&status=ANSWERED")).toEqual([ids[0]]);
    expect(await list("category=NONE&status=NONE")).toHaveLength(3);
    expect((await get("/api/admin/inquiries", cookie)).status).toBe(403);
  });

  it("답변하면 답변 완료로 바꾸고 회원에게 알린다", async () => {
    const { id } = (await ask({ title: "배송 문의" })).body;
    expect((await get(`/api/admin/inquiries/${id}`, admin)).body).toMatchObject({ title: "배송 문의", nickname: expect.any(String) });
    expect((await answer(id, "내일 도착합니다.")).status).toBe(204);
    expect(await detail(id)).toMatchObject({ status: "ANSWERED", answer: "내일 도착합니다.", answeredAt: expect.any(String) });
    expect(await rows("SELECT answered_by FROM inquiries WHERE id = ?", [id])).toEqual([{ answered_by: adminId }]);
    expect(await rows("SELECT user_id, type, title, content, link_path FROM notifications")).toEqual([
      {
        user_id: me, type: "INQUIRY", title: "문의 답변 등록", content: "「배송 문의」 문의에 답변이 등록되었습니다.",
        link_path: `/support/inquiries/${id}`,
      },
    ]);
  });

  it("동시에 답변해도 한 번만 저장하고 알린다", async () => {
    const { id } = (await ask()).body;
    const results = await Promise.all([answer(id, "가"), answer(id, "나")]);
    expect(results.map((res) => res.status).sort()).toEqual([204, 409]);
    expect(await rows("SELECT id FROM notifications")).toHaveLength(1);
  });

  it("빈 답변과 1,000자가 넘는 답변, 회원의 답변은 거절한다", async () => {
    const { id } = (await ask()).body;
    for (const text of ["", " ", "가".repeat(1001), null]) expect((await answer(id, text)).body.code).toBe("INVALID_INPUT");
    expect((await answer(id, "답변", cookie)).status).toBe(403);
    expect((await answer(999999)).status).toBe(404);
    expect((await answer(id, "가".repeat(1000))).status).toBe(204);
  });
});
