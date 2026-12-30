import bcrypt from "bcrypt";
import type { RowDataPacket } from "mysql2";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.ts";
import { pool, withTransaction } from "../src/db.ts";
import { insertUser } from "../src/modules/users/users.repository.ts";
import { addBook, addMemberBook, addNew, insert, resetDb } from "./book-fixtures.ts";

const password = "Test1234!";
const passwordHash = await bcrypt.hash(password, 4);

async function loginAs(nickname: string, phone: string) {
  const email = `${phone}@example.com`;
  const id = await withTransaction((conn) =>
    insertUser(conn, {
      email, passwordHash, name: "김회원", nickname, phone, birthDate: "2000-01-02", role: "USER", pointBalance: 0,
    }),
  );
  const res = await request(app).post("/api/auth/login").send({ email, password });
  return { id, cookie: res.headers["set-cookie"]![0]!.split(";")[0]! };
}
type Member = Awaited<ReturnType<typeof loginAs>>;
let me: Member;

const add = (bookId: unknown, member = me) =>
  request(app).post("/api/wishlists").set("Cookie", member.cookie).send({ bookId });
const remove = (bookId: unknown, member = me) =>
  request(app).delete(`/api/wishlists/${bookId}`).set("Cookie", member.cookie);
const list = async (member = me) =>
  (await request(app).get("/api/wishlists").set("Cookie", member.cookie)).body.books as { id: number }[];
const wished = async (bookId: number, member = me) =>
  (await request(app).get(`/api/wishlists/${bookId}`).set("Cookie", member.cookie)).body.wished;

async function fill(count: number): Promise<number[]> {
  const ids: number[] = [];
  for (let i = 0; i < count; i++) {
    const bookId = await addBook(`책 ${i}`);
    await insert("wishlists", { user_id: me.id, book_id: bookId });
    ids.push(bookId);
  }
  return ids;
}
async function countWishes(): Promise<number> {
  const [rows] = await pool.query<RowDataPacket[]>("SELECT COUNT(*) AS n FROM wishlists WHERE user_id = ?", [me.id]);
  return rows[0]!.n;
}

beforeEach(async () => {
  await resetDb();
  me = await loginAs("책갈피", "01011112222");
});
afterAll(() => pool.end());

describe("관심 도서 등록 (FR-SC-07)", () => {
  it("등록하고 해제하며, 같은 요청을 두 번 보내도 성공한다", async () => {
    const id = await addBook("달빛 서점");
    expect(await wished(id)).toBe(false);
    for (let i = 0; i < 2; i++) expect((await add(id)).status).toBe(204);
    expect(await wished(id)).toBe(true);
    expect(await countWishes()).toBe(1);
    for (let i = 0; i < 2; i++) expect((await remove(id)).status).toBe(204);
    expect(await wished(id)).toBe(false);
  });

  it("최근 등록한 순서로 보여주고, 지금 파는 상품이 없는 도서도 보여준다", async () => {
    const old = await addBook("상품 없음");
    const recent = await addBook("판매중");
    await addNew(recent);
    await addMemberBook(recent, { price: 7000 });
    await insert("wishlists", { user_id: me.id, book_id: old, created_at: "2024-01-01 00:00:00" });
    await add(recent);
    expect(await list()).toEqual([
      { id: recent, title: "판매중", author: "저자", publisher: "출판사", coverUrl: null, newPrice: 18000, newStatus: "ON_SALE", usedLowestPrice: 7000, listPrice: 20000, targetPrice: null },
      { id: old, title: "상품 없음", author: "저자", publisher: "출판사", coverUrl: null, newPrice: null, newStatus: null, usedLowestPrice: null, listPrice: 20000, targetPrice: null },
    ]);
  });

  it("다른 회원의 관심 도서는 보거나 해제할 수 없다", async () => {
    const other = await loginAs("다른회원", "01033334444");
    const id = await addBook("책");
    await add(id);
    expect(await list(other)).toEqual([]);
    expect(await wished(id, other)).toBe(false);
    await remove(id, other);
    expect(await wished(id)).toBe(true);
  });

  it("100권까지 등록하고, 101권째는 해제하도록 안내한다", async () => {
    const [first] = await fill(99);
    const [hundredth, extra] = [await addBook("100번째"), await addBook("101번째")];
    expect((await add(hundredth)).status).toBe(204);
    const res = await add(extra);
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("WISHLIST_FULL");
    expect(res.body.message).toContain("해제");
    // 이미 등록한 도서는 100권이어도 성공한다.
    expect((await add(hundredth)).status).toBe(204);
    await remove(first);
    expect((await add(extra)).status).toBe(204);
    expect(await countWishes()).toBe(100);
  });

  it("99권일 때 동시에 5권을 등록해도 한 권만 성공한다", async () => {
    await fill(99);
    const ids = await Promise.all(Array.from({ length: 5 }, (_, i) => addBook(`동시 ${i}`)));
    const statuses = (await Promise.all(ids.map((id) => add(id)))).map((res) => res.status);
    expect(statuses.sort()).toEqual([204, 409, 409, 409, 409]);
    expect(await countWishes()).toBe(100);
  });

  it("비회원은 401, 없는 도서는 404, 잘못된 번호는 400을 돌려준다", async () => {
    const id = await addBook("책");
    const guest = { id: 0, cookie: "" };
    expect((await request(app).get("/api/wishlists")).body.code).toBe("LOGIN_REQUIRED");
    expect((await add(id, guest)).status).toBe(401);
    expect((await remove(id, guest)).status).toBe(401);
    expect((await add(999999)).status).toBe(404);
    for (const bad of ["abc", 0, undefined]) expect((await add(bad)).status).toBe(400);
    expect((await remove("abc")).status).toBe(400);
  });
});
