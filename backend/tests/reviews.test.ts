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
const folder = uploadFolder("reviews");
const saved = () => (existsSync(folder) ? readdirSync(folder) : []);
const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(100, 1)]);
const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(100, 1)]);

let phone = 3000_0000;
let count = 0;
let me: number;
let cookie: string;
let admin: string;
let book: number;
let product: number;

const rows = async (sql: string, values: unknown[] = []) => (await pool.query<RowDataPacket[]>(sql, values))[0];
const get = (path: string, who = cookie) => request(app).get(path).set("Cookie", who);
const remove = (path: string, who = cookie) => request(app).delete(path).set("Cookie", who).send({});
const mine = async (who = cookie) => (await get(`/api/books/${book}/reviews/mine`, who)).body;
const list = async (page = "1") => (await request(app).get(`/api/books/${book}/reviews?page=${page}`)).body;
const rating = async () => {
  const { ratingAvg, reviewCount } = (await request(app).get(`/api/books/${book}`)).body;
  return [ratingAvg, reviewCount];
};

type Input = { rating?: string | number; content?: string; images?: Buffer[]; keep?: string[] };
function send(method: "post" | "put", path: string, { rating = 5, content = "재미있어요.", images = [], keep = [] }: Input, who: string) {
  const form = request(app)[method](path).set("Cookie", who);
  form.field("rating", String(rating)).field("content", content);
  for (const url of keep) form.field("keepImageUrls", url);
  images.forEach((image, i) => form.attach("images", image, `내 사진 ${i}.jpg`));
  return form;
}
const write = (input: Input = {}, who = cookie, id = book) => send("post", `/api/books/${id}/reviews`, input, who);
const edit = (id: number, input: Input = {}, who = cookie) => send("put", `/api/reviews/${id}`, input, who);

async function login(email: string, nickname: string, role: "USER" | "ADMIN" = "USER"): Promise<[number, string]> {
  const id = await withTransaction((conn) =>
    insertUser(conn, {
      email, passwordHash, name: "김회원", nickname, phone: `010${++phone}`,
      birthDate: "2000-01-02", role, pointBalance: 0,
    }),
  );
  const res = await request(app).post("/api/auth/login").send({ email, password });
  return [id, res.headers["set-cookie"]![0]!.split(";")[0]!];
}

async function buy(userId: number, productId = product, status = "CONFIRMED"): Promise<number> {
  const order = await insert("orders", {
    order_no: `R${++count}`, user_id: userId, status: "PAID", items_amount: 1000, pay_amount: 1000,
    recipient: "김수령", recipient_phone: "01012345678", zipcode: "00101", address: "주소", expires_at: new Date(),
  });
  const delivery = await insert("deliveries", { order_id: order, status: "DELIVERED" });
  return insert("order_items", {
    order_id: order, delivery_id: delivery, product_id: productId, quantity: 1, unit_price: 1000, status,
  });
}

// 구매확정한 다른 회원을 만든다.
async function reader(nickname: string): Promise<string> {
  const [id, session] = await login(`${++count}@example.com`, nickname);
  await buy(id);
  return session;
}

beforeEach(async () => {
  await resetDb();
  rmSync(folder, { recursive: true, force: true });
  [me, cookie] = await login("review@example.com", "리뷰왕");
  [, admin] = await login("admin@example.com", "관리자", "ADMIN");
  book = await addBook("달빛 서점");
  product = await addNew(book);
});
afterAll(async () => {
  rmSync(folder, { recursive: true, force: true });
  await pool.end();
});

describe("리뷰 등록 (FR-PO-07)", () => {
  it("구매확정한 도서에 사진과 함께 등록하고, 평점과 목록에 반영한다", async () => {
    expect(await mine()).toEqual({ status: "NOT_CONFIRMED", review: null });
    const item = await buy(me);
    expect(await mine()).toEqual({ status: "WRITABLE", review: null });

    const res = await write({ rating: 4, content: "  고양이가 귀여워요.\n또 읽을래요.  ", images: [jpg, png] });
    expect(res.status).toBe(201);
    const review = {
      id: res.body.id, nickname: "리뷰왕", rating: 4, content: "고양이가 귀여워요.\n또 읽을래요.",
      imageUrls: [expect.stringMatching(/^\/api\/review-images\/.+\.jpg$/), expect.stringMatching(/\.png$/)],
      createdAt: expect.any(String),
    };
    expect(await list()).toEqual({ reviews: [review], total: 1, page: 1, pageSize: 10 });
    expect(await mine()).toEqual({ status: "WRITTEN", review });
    expect(await rating()).toEqual([4, 1]);
    expect((await rows("SELECT order_item_id AS n FROM reviews"))[0]!.n).toBe(item);

    const image = await request(app).get((await list()).reviews[0].imageUrls[0]);
    expect([image.status, image.headers["content-type"], image.headers["cache-control"]]).toEqual([200, "image/jpeg", "no-cache"]);
  });

  it("직매입 중고와 회원 중고로 산 도서에도 등록할 수 있다", async () => {
    for (const productId of [await addBuybackBook(book), await addMemberBook(book)]) {
      const [id, session] = await login(`${++count}@example.com`, `독자${count}`);
      await buy(id, productId);
      expect((await write({}, session)).status).toBe(201);
    }
    expect(await rating()).toEqual([5, 2]);
  });

  it("구매확정하지 않았으면 등록할 수 없고 사진도 남기지 않는다", async () => {
    for (const status of ["ORDERED", "CANCELED", "RETURN_REQUESTED", "DISPUTED", "REFUNDED"]) await buy(me, product, status);
    await buy(me, await addNew(await addBook("다른 책")));
    await reader("다른독자");
    const res = await write({ images: [jpg] });
    expect([res.status, res.body.code]).toEqual([409, "NOT_CONFIRMED"]);
    expect([saved(), await rating()]).toEqual([[], [0, 0]]);
  });

  it("여러 번 사도 한 번만 등록하고, 동시에 보내도 하나만 저장한다", async () => {
    await buy(me);
    await buy(me);
    const results = await Promise.all(Array.from({ length: 4 }, () => write({ images: [jpg] })));
    expect(results.map((res) => res.status).sort()).toEqual([201, 409, 409, 409]);
    expect((await write()).body.code).toBe("ALREADY_REVIEWED");
    expect([saved().length, await rating()]).toEqual([1, [5, 1]]);
  });

  it("평점은 1~5점의 정수, 내용은 1~500자만 받는다", async () => {
    await buy(me);
    for (const value of ["0", "6", "4.5", "", "abc"]) expect((await write({ rating: value })).status).toBe(400);
    for (const content of ["   ", "가".repeat(501)]) expect((await write({ content })).status).toBe(400);
    expect((await request(app).post(`/api/books/${book}/reviews`).set("Cookie", cookie).send({})).status).toBe(400);
    expect(await rating()).toEqual([0, 0]);
    // 줄바꿈은 브라우저가 \r\n으로 보내도 한 글자로 센다.
    const content = `${"가".repeat(249)}\r\n${"나".repeat(250)}`;
    expect((await write({ content })).status).toBe(201);
    expect((await mine()).review.content).toHaveLength(500);
  });

  it("사진은 3장, 한 장에 4MB까지, 사진 파일만 받는다", async () => {
    await buy(me);
    const big = (size: number) => Buffer.concat([jpg, Buffer.alloc(size - jpg.length)]);
    const LIMIT = 4 * 1024 * 1024;
    expect((await write({ images: [jpg, jpg, jpg, jpg] })).status).toBe(400);
    expect((await write({ images: [big(LIMIT + 1)] })).status).toBe(400);
    expect((await write({ images: [jpg, Buffer.from("<script>")] })).status).toBe(400);
    expect(saved()).toEqual([]);
    expect((await write({ images: [big(LIMIT), jpg, png] })).status).toBe(201);
    expect(saved()).toHaveLength(3);
  });

  it("없는 도서와 로그인하지 않은 요청을 막는다", async () => {
    expect((await write({}, cookie, 999999)).status).toBe(404);
    expect((await request(app).get("/api/books/999999/reviews")).status).toBe(404);
    expect((await request(app).post(`/api/books/${book}/reviews`)).status).toBe(401);
    expect((await request(app).get(`/api/books/${book}/reviews/mine`)).status).toBe(401);
    for (const name of ["a.jpg", "..%2F..%2Fpackage.json", `${"0".repeat(36)}.jpg`]) {
      expect((await request(app).get(`/api/review-images/${name}`)).status).toBe(404);
    }
  });
});

describe("도서 평점과 리뷰 목록", () => {
  it("평균은 소수 둘째 자리까지 저장하고, 동시에 등록해도 맞는다", async () => {
    const readers = [await reader("독자1"), await reader("독자2"), await reader("독자3")];
    const results = await Promise.all(readers.map((who, i) => write({ rating: [5, 4, 4][i] }, who)));
    expect(results.map((res) => res.status)).toEqual([201, 201, 201]);
    expect(await rating()).toEqual([4.33, 3]);
  });

  it("최신순으로 10개씩 보여주고, 탈퇴한 회원의 닉네임은 숨긴다", async () => {
    for (let i = 1; i <= 11; i++) {
      const id = await insert("users", {
        email: `r${i}@example.com`, password_hash: "x", name: "김독자", nickname: `독자${i}`,
        status: i === 11 ? "WITHDRAWN" : "ACTIVE",
      });
      await insert("reviews", { user_id: id, book_id: book, order_item_id: await buy(id), rating: 3, content: `리뷰 ${i}` });
    }
    const first = await list();
    expect([first.total, first.reviews.length]).toEqual([11, 10]);
    expect(first.reviews.slice(0, 2)).toMatchObject([
      { content: "리뷰 11", nickname: "탈퇴한 회원", imageUrls: [] },
      { content: "리뷰 10", nickname: "독자10" },
    ]);
    expect((await list("2")).reviews.map((review: { content: string }) => review.content)).toEqual(["리뷰 1"]);
  });
});

describe("리뷰 수정과 삭제 (FR-PO-07)", () => {
  it("평점과 내용을 바꾸고, 뺀 사진만 지운다", async () => {
    await buy(me);
    const { id } = (await write({ rating: 2, images: [jpg, png] })).body;
    const [first, second] = (await mine()).review.imageUrls;
    expect((await edit(id, { rating: 5, content: "다시 읽으니 좋아요.", keep: [second], images: [jpg] })).status).toBe(204);
    const { review } = await mine();
    expect(review).toMatchObject({ rating: 5, content: "다시 읽으니 좋아요.", imageUrls: [second, expect.stringMatching(/\.jpg$/)] });
    expect(saved().sort()).toEqual(review.imageUrls.map((url: string) => url.split("/").at(-1)).sort());
    expect((await request(app).get(first)).status).toBe(404);
    expect(await rating()).toEqual([5, 1]);
    expect((await edit(id)).status).toBe(204);
    expect([(await mine()).review.imageUrls, saved()]).toEqual([[], []]);
  });

  it("남긴 사진과 새 사진을 합쳐 3장까지이고, 내 리뷰의 사진만 남길 수 있다", async () => {
    await buy(me);
    const { id } = (await write({ images: [jpg, png] })).body;
    const keep = (await mine()).review.imageUrls;
    expect((await edit(id, { keep, images: [jpg, jpg] })).status).toBe(400);
    expect((await edit(id, { keep: ["/api/admin/return-images/a.jpg"], images: [jpg] })).status).toBe(409);
    expect(saved()).toHaveLength(2);
    expect((await edit(id, { keep, images: [jpg] })).status).toBe(204);
    expect(saved()).toHaveLength(3);
  });

  it("본인이 삭제하면 평점과 사진에서 빠지고, 다시 등록할 수 있다", async () => {
    await buy(me);
    await write({ rating: 5 }, await reader("다른독자"));
    const { id } = (await write({ rating: 1, images: [jpg] })).body;
    expect(await rating()).toEqual([3, 2]);
    expect((await remove(`/api/reviews/${id}`)).status).toBe(204);
    expect([await rating(), saved(), (await mine()).status]).toEqual([[5, 1], [], "WRITABLE"]);
    expect((await write({ rating: 3 })).status).toBe(201);
    expect(await rating()).toEqual([4, 2]);
  });

  it("다른 회원의 리뷰는 수정하거나 삭제할 수 없다", async () => {
    await buy(me);
    const { id } = (await write({ rating: 4 })).body;
    const other = await reader("다른독자");
    expect((await edit(id, { rating: 1, images: [jpg] }, other)).status).toBe(404);
    expect((await remove(`/api/reviews/${id}`, other)).status).toBe(404);
    expect((await remove("/api/reviews/999999")).status).toBe(404);
    expect((await request(app).put(`/api/reviews/${id}`)).status).toBe(401);
    expect((await request(app).delete(`/api/reviews/${id}`)).status).toBe(401);
    expect([await rating(), saved()]).toEqual([[4, 1], []]);
  });
});

describe("관리자 리뷰 삭제 (FR-MF-10)", () => {
  it("평점과 목록에서 빼고, 회원이 다시 등록하거나 지우지 못하게 한다", async () => {
    await buy(me);
    const { id } = (await write({ rating: 1, images: [jpg] })).body;
    await write({ rating: 5 }, await reader("다른독자"));
    expect((await remove(`/api/admin/reviews/${id}`, admin)).status).toBe(204);
    expect([await rating(), (await list()).total, saved()]).toEqual([[5, 1], 1, []]);
    expect(await mine()).toEqual({ status: "REMOVED", review: null });

    await buy(me);
    const again = await write({ images: [jpg] });
    expect([again.status, again.body.code]).toEqual([409, "REVIEW_REMOVED"]);
    // 줄을 지우고 다시 등록하는 방법도 막는다.
    expect((await remove(`/api/reviews/${id}`)).status).toBe(404);
    expect((await edit(id, { images: [jpg] })).status).toBe(404);
    expect((await remove(`/api/admin/reviews/${id}`, admin)).status).toBe(404);
    expect([await rating(), saved()]).toEqual([[5, 1], []]);
  });

  it("관리자만 삭제할 수 있다", async () => {
    await buy(me);
    const { id } = (await write()).body;
    expect((await remove(`/api/admin/reviews/${id}`)).status).toBe(403);
    expect((await request(app).delete(`/api/admin/reviews/${id}`)).status).toBe(401);
    expect(await rating()).toEqual([5, 1]);
  });
});
