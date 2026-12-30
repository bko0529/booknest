import bcrypt from "bcrypt";
import type { RowDataPacket } from "mysql2";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.ts";
import { pool, withTransaction } from "../src/db.ts";
import { koreanDate, koreanTomorrow } from "../src/format-date.ts";
import { insertUser } from "../src/modules/users/users.repository.ts";
import { addBook, addMemberBook, insert, resetDb } from "./book-fixtures.ts";

const password = "Test1234!";
const passwordHash = await bcrypt.hash(password, 4);
const today = () => koreanDate(new Date());
let me: number;
let cookie: string;
let otherCookie: string;
let book: number;
let isbn: string;
let count = 0;

const rows = async (sql: string, values: unknown[] = []) => (await pool.query<RowDataPacket[]>(sql, values))[0];
const call = (method: "get" | "post" | "put" | "delete", path: string, body?: object, who = cookie) => {
  const req = request(app)[method](path).set("Cookie", who);
  return body ? req.send(body) : req;
};
const shelf = async (query = "", who = cookie) => (await call("get", `/api/bookshelf-items${query}`, undefined, who)).body;
const add = (value: string, status = "READING", who = cookie) => call("post", "/api/bookshelf-items", { isbn: value, status }, who);
const item = async (id = book) => (await call("get", `/api/bookshelf-items/${id}`)).body;
const change = (body: object, id = book, who = cookie) => call("put", `/api/bookshelf-items/${id}`, body, who);
const note = { sentence: "밤마다 책이 말을 걸었다.", page: 12, thought: "다시 읽고 싶다." };
const write = (body: object = {}, id = book, who = cookie) => call("post", `/api/bookshelf-items/${id}/notes`, { ...note, ...body }, who);
const isbnOf = async (id: number) => (await rows("SELECT isbn FROM books WHERE id = ?", [id]))[0]!.isbn as string;

async function join(nickname: string): Promise<[number, string]> {
  const email = `shelf${++count}@example.com`;
  const id = await withTransaction((conn) =>
    insertUser(conn, {
      email, passwordHash, name: "김회원", nickname, phone: `0102000${String(count).padStart(4, "0")}`,
      birthDate: "2000-01-02", role: "USER", pointBalance: 0,
    }),
  );
  const res = await request(app).post("/api/auth/login").send({ email, password });
  return [id, res.headers["set-cookie"]![0]!.split(";")[0]!];
}

async function buyBook(bookId: number, status = "CONFIRMED", userId = me): Promise<void> {
  const orderId = await insert("orders", {
    order_no: `B${++count}`, user_id: userId, status: "PAID", items_amount: 1000, pay_amount: 1000,
    recipient: "김수령", recipient_phone: "01012345678", zipcode: "00101", address: "주소", expires_at: new Date(),
  });
  const deliveryId = await insert("deliveries", { order_id: orderId, status: "DELIVERED" });
  await insert("order_items", {
    order_id: orderId, delivery_id: deliveryId, product_id: await addMemberBook(bookId), unit_price: 1000, status,
    confirmed_at: status === "CONFIRMED" ? new Date(Date.now() + count * 1000) : null,
  });
}

beforeEach(async () => {
  await resetDb();
  [me, cookie] = await join("책읽는이");
  [, otherCookie] = await join("다른이");
  book = await addBook("달빛 서점", { author: "한지우", cover_url: "/cover.jpg" });
  isbn = await isbnOf(book);
});
afterAll(() => pool.end());

describe("내 책장 (FR-RD-01)", () => {
  it("읽는 중이나 다 읽음으로 담으면 오늘 날짜를 저장하고, 상태별로 보여준다", async () => {
    const done = await addBook("느린 우체통");
    expect((await add(isbn)).body).toEqual({ bookId: book });
    expect((await add(await isbnOf(done), "DONE")).status).toBe(201);
    expect(await shelf()).toEqual({
      status: "READING", counts: { READING: 1, DONE: 1 }, total: 1, page: 1, pageSize: 20,
      items: [
        {
          bookId: book, isbn, title: "달빛 서점", author: "한지우", coverUrl: "/cover.jpg", status: "READING",
          startedOn: today(), finishedOn: null, noteCount: 0,
        },
      ],
    });
    expect((await shelf("?status=DONE")).items).toMatchObject([{ bookId: done, startedOn: null, finishedOn: today() }]);
    expect((await shelf("?status=NONE")).status).toBe("READING");
  });

  it("같은 도서는 한 번만 담고, 없는 도서와 잘못된 상태는 담지 않는다", async () => {
    const codes = (await Promise.all([add(isbn), add(isbn), add(isbn)])).map((res) => res.status).sort();
    expect(codes).toEqual([201, 409, 409]);
    expect((await add(isbn, "DONE")).body.code).toBe("ALREADY_ON_SHELF");
    expect((await add("9780000000000")).status).toBe(404);
    expect((await add("123")).body.code).toBe("INVALID_INPUT");
    expect((await add(isbn, "SOLD")).body.code).toBe("INVALID_INPUT");
  });

  it("상태와 날짜를 바꾼다. 오늘까지 입력할 수 있고, 다 읽은 날은 시작한 날과 같아도 된다", async () => {
    await add(isbn);
    const ok = [
      { status: "DONE", startedOn: "2026-01-02", finishedOn: "2026-01-02" },
      { status: "DONE", startedOn: null, finishedOn: today() },
      { status: "DONE", startedOn: null, finishedOn: null },
      { status: "READING", startedOn: today(), finishedOn: null },
    ];
    for (const state of ok) {
      expect((await change(state)).status).toBe(204);
      expect(await item()).toMatchObject(state);
    }
    const bad = [
      { status: "DONE", startedOn: "2026-01-02", finishedOn: "2026-01-01" },
      { status: "DONE", startedOn: null, finishedOn: koreanTomorrow() },
      { status: "READING", startedOn: koreanTomorrow(), finishedOn: null },
      { status: "READING", startedOn: "2026-01-02", finishedOn: "2026-01-03" },
    ];
    for (const state of bad) expect((await change(state)).body.code).toBe("INVALID_READING_DATE");
    for (const startedOn of ["2026-02-30", "2026.01.02", "", 20260102]) {
      expect((await change({ status: "READING", startedOn, finishedOn: null })).body.code).toBe("INVALID_INPUT");
    }
    expect(await item()).toMatchObject(ok.at(-1)!);
  });

  it("구매확정한 도서를 한 번씩 최근 순서로 보여주고, 책장에 담으면 뺀다", async () => {
    const [second, waiting] = [await addBook("느린 우체통"), await addBook("아직")];
    for (const id of [book, second, book]) await buyBook(id);
    await buyBook(waiting, "ORDERED");
    const confirmed = async (who = cookie) => (await call("get", "/api/confirmed-books", undefined, who)).body;
    expect(await confirmed()).toMatchObject({ total: 2, page: 1, books: [{ bookId: book, isbn }, { bookId: second }] });
    await add(isbn);
    expect(await confirmed()).toMatchObject({ total: 1, books: [{ bookId: second }] });
    expect((await confirmed(otherCookie)).total).toBe(0);
  });

  it("다 읽은 책은 최근에 읽은 순서로 20권씩 나눈다", async () => {
    for (let i = 1; i <= 21; i++) {
      await insert("bookshelf_items", {
        user_id: me, book_id: await addBook(`책 ${i}`), status: "DONE", finished_on: `2026-01-${String(i).padStart(2, "0")}`,
      });
    }
    const first = await shelf("?status=DONE");
    expect(first.items).toHaveLength(20);
    expect(first.items[0]).toMatchObject({ title: "책 21" });
    expect((await shelf("?status=DONE&page=2")).items).toMatchObject([{ title: "책 1" }]);
  });
});

describe("독서 기록 (FR-RD-01)", () => {
  beforeEach(() => add(isbn));

  it("문장과 감상을 기록하고 고치고 지운다", async () => {
    const { id } = (await write()).body;
    await write({ sentence: null, page: null });
    expect(await item()).toMatchObject({ noteCount: 2, notes: [{ sentence: null, thought: note.thought }, { id, ...note }] });
    expect((await call("put", `/api/reading-notes/${id}`, { sentence: " 고친 문장 ", page: null, thought: "" })).status).toBe(204);
    expect((await item()).notes[1]).toMatchObject({ id, sentence: "고친 문장", page: null, thought: null });
    expect((await call("delete", `/api/reading-notes/${id}`)).status).toBe(204);
    expect((await call("delete", `/api/reading-notes/${id}`)).body.code).toBe("NOTE_NOT_FOUND");
    expect((await item()).notes).toHaveLength(1);
  });

  it("문장은 200자, 감상은 500자까지이고 하나는 꼭 입력한다", async () => {
    expect((await write({ sentence: "가".repeat(200), thought: "가".repeat(500), page: 1 })).status).toBe(201);
    for (const body of [{ sentence: "가".repeat(201) }, { thought: "가".repeat(501) }, { page: 0 }, { page: 1.5 }, { page: 100_000 }]) {
      expect((await write(body)).body.code).toBe("INVALID_INPUT");
    }
    expect((await write({ sentence: " ", page: null, thought: "" })).body.code).toBe("NOTE_EMPTY");
    expect((await write({ sentence: "" })).body.code).toBe("SENTENCE_REQUIRED");
    expect((await item()).notes).toHaveLength(1);
  });

  it("책장에서 도서를 빼면 기록도 지워진다", async () => {
    await write();
    expect((await call("delete", `/api/bookshelf-items/${book}`)).status).toBe(204);
    expect(await rows("SELECT id FROM reading_notes")).toEqual([]);
    for (const res of [await call("delete", `/api/bookshelf-items/${book}`), await write(), await call("get", `/api/bookshelf-items/${book}`)]) {
      expect([res.status, res.body.code]).toEqual([404, "SHELF_ITEM_NOT_FOUND"]);
    }
  });
});

describe("본인 확인 (FR-RD-01)", () => {
  it("다른 회원은 내 책장과 기록을 보거나 바꿀 수 없다", async () => {
    await add(isbn);
    const { id } = (await write()).body;
    const state = { status: "DONE", startedOn: null, finishedOn: null };
    const attempts = [
      call("get", `/api/bookshelf-items/${book}`, undefined, otherCookie), change(state, book, otherCookie),
      call("delete", `/api/bookshelf-items/${book}`, undefined, otherCookie), write({}, book, otherCookie),
      call("put", `/api/reading-notes/${id}`, note, otherCookie), call("delete", `/api/reading-notes/${id}`, undefined, otherCookie),
    ];
    for (const res of await Promise.all(attempts)) expect(res.status).toBe(404);
    expect((await shelf("", otherCookie)).counts).toEqual({ READING: 0, DONE: 0 });
    // 같은 도서를 담은 다른 회원에게도 내 기록은 보이지 않는다.
    await add(isbn, "READING", otherCookie);
    expect((await call("get", `/api/bookshelf-items/${book}`, undefined, otherCookie)).body.notes).toEqual([]);
    expect(await item()).toMatchObject({ status: "READING", notes: [{ id, ...note }] });
  });

  it("비회원은 쓸 수 없다", async () => {
    const attempts = [
      call("get", "/api/bookshelf-items", undefined, ""), add(isbn, "READING", ""), write({}, book, ""),
      call("put", "/api/reading-notes/1", note, ""), call("get", "/api/confirmed-books", undefined, ""),
    ];
    for (const res of await Promise.all(attempts)) expect(res.status).toBe(401);
  });
});
