import bcrypt from "bcrypt";
import request from "supertest";
import { afterAll, beforeEach, expect, it } from "vitest";
import { app } from "../src/app.ts";
import { pool, withTransaction } from "../src/db.ts";
import { insertUser } from "../src/modules/users/users.repository.ts";
import { addBook, resetDb } from "./book-fixtures.ts";

// 앱 화면이 부르는 순서대로, 쿠키 없이 앱 토큰만으로 책장과 독서 기록을 쓴다. 자세한 규칙은 bookshelf.test.ts에서 확인한다.
const password = "Test1234!";
const passwordHash = await bcrypt.hash(password, 4);
let count = 0;
let token: string;

const send = (method: "get" | "post" | "put" | "delete", path: string, body?: object, who = token) =>
  request(app)[method](path).set("Authorization", `Bearer ${who}`).send(body);

async function join(nickname: string): Promise<string> {
  const email = `appread${++count}@example.com`;
  const phone = `0108${String(count).padStart(7, "0")}`;
  await withTransaction((conn) =>
    insertUser(conn, { email, passwordHash, name: "김회원", nickname, phone, birthDate: "2000-01-02", role: "USER", pointBalance: 0 }),
  );
  return (await request(app).post("/api/auth/login").send({ email, password, client: "APP" })).body.token;
}

beforeEach(async () => {
  await resetDb();
  token = await join("책읽는이");
});
afterAll(() => pool.end());

it("찾은 책을 담고 기록을 쓰고 고치고 지운 뒤 책장에서 뺀다 (FR-RD-01)", async () => {
  const bookId = await addBook("달빛 서점");
  const [found] = (await send("get", `/api/book-lookups?query=${encodeURIComponent("달빛")}`)).body.books;
  expect((await send("post", "/api/bookshelf-items", { isbn: found.isbn, status: "READING" })).body).toEqual({ bookId });
  expect((await send("get", "/api/bookshelf-items?status=READING&page=1")).body).toMatchObject({
    status: "READING", counts: { READING: 1, DONE: 0 }, total: 1, items: [{ bookId, noteCount: 0 }],
  });
  expect((await send("get", "/api/bookshelf-items?status=DONE&page=1")).body).toMatchObject({ total: 0, items: [] });

  const path = `/api/bookshelf-items/${bookId}`;
  expect((await send("put", path, { status: "DONE", startedOn: null, finishedOn: "2026-12-02" })).status).toBe(204);
  expect((await send("post", `${path}/notes`, { sentence: "문장", page: 3, thought: null })).status).toBe(201);
  const { notes } = (await send("get", path)).body;
  expect(notes).toMatchObject([{ sentence: "문장", page: 3, thought: null }]);
  const notePath = `/api/reading-notes/${notes[0].id}`;
  // 다른 회원은 볼 수도 고칠 수도 없다.
  const other = await join("다른이");
  expect((await send("get", path, undefined, other)).status).toBe(404);
  expect((await send("delete", notePath, undefined, other)).status).toBe(404);
  expect((await send("put", notePath, { sentence: null, page: null, thought: "감상" })).status).toBe(204);
  expect((await send("delete", notePath)).status).toBe(204);
  expect((await send("delete", path)).status).toBe(204);
  expect((await send("get", path)).status).toBe(404);
});

it("담을 수 있는 구매확정 도서는 다른 목록과 같은 모양으로 온다 (FR-RD-01)", async () => {
  expect((await send("get", "/api/confirmed-books?page=1")).body).toEqual({ books: [], total: 0, page: 1, pageSize: 20 });
});
