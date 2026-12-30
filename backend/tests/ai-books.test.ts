import bcrypt from "bcrypt";
import type { RowDataPacket } from "mysql2";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.ts";
import { pool, withTransaction } from "../src/db.ts";
import * as ai from "../src/external/ai.ts";
import * as bookInfo from "../src/external/book-info.ts";
import { pickBook } from "../src/modules/ai/shelf-photos.service.ts";
import { insertUser } from "../src/modules/users/users.repository.ts";
import { addBook, addMemberBook, addNew, resetDb } from "./book-fixtures.ts";

vi.mock("../src/external/ai.ts", async (original) => {
  const real = await original<typeof ai>();
  return { ...real, readShelf: vi.fn(real.readShelf), recommendBooks: vi.fn(real.recommendBooks) };
});
vi.mock("../src/external/book-info.ts", async (original) => {
  const real = await original<typeof bookInfo>();
  return { ...real, searchBookInfo: vi.fn(real.searchBookInfo) };
});
const readShelf = vi.mocked(ai.readShelf);
const recommendBooks = vi.mocked(ai.recommendBooks);
const searchBookInfo = vi.mocked(bookInfo.searchBookInfo);

const password = "Test1234!";
const passwordHash = await bcrypt.hash(password, 4);
const photo = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(96, 1)]);
// 모의 도서 정보 API에 있는 책
const MOON = "9788900000015";
let me: number;
let cookie: string;
let count = 0;

const rows = async (sql: string, values: unknown[] = []) => (await pool.query<RowDataPacket[]>(sql, values))[0];
const call = (method: "get" | "post" | "put" | "delete", path: string, body?: object, who = cookie) => {
  const req = request(app)[method](path).set("Cookie", who);
  return body ? req.send(body) : req;
};
const readPhoto = (images = [photo], who = cookie) => {
  const form = request(app).post("/api/shelf-photos").set("Cookie", who);
  for (const image of images) form.attach("images", image, "책장.jpg");
  return form;
};
const ask = (wish: unknown, budget: unknown = 20_000, who = cookie) =>
  call("post", "/api/book-recommendations", { wish, budget }, who);
const addDraft = (isbns: string[], who = cookie) => call("post", "/api/listing-drafts", { isbns }, who);
const drafts = async (who = cookie) => (await call("get", "/api/listing-drafts", undefined, who)).body.books;
const isbnOf = async (id: number) => (await rows("SELECT isbn FROM books WHERE id = ?", [id]))[0]!.isbn as string;

async function join(nickname: string, agreed = true): Promise<[number, string]> {
  const email = `books${++count}@example.com`;
  const id = await withTransaction((conn) =>
    insertUser(conn, {
      email, passwordHash, name: "김회원", nickname, phone: `0104000${String(count).padStart(4, "0")}`,
      birthDate: "2000-01-02", role: "USER", pointBalance: 0,
    }),
  );
  if (agreed) await pool.query("INSERT INTO user_agreements (user_id, type, version) VALUES (?, 'AI_SEND', '1.0')", [id]);
  const res = await request(app).post("/api/auth/login").send({ email, password });
  return [id, res.headers["set-cookie"]![0]!.split(";")[0]!];
}

beforeEach(async () => {
  await resetDb();
  vi.clearAllMocks();
  [me, cookie] = await join("책방주인");
});
afterAll(() => pool.end());

describe("책장 사진에서 책 찾기 (FR-MK-22)", () => {
  it("저장된 도서와 도서 정보 API에서 후보를 찾고, 못 찾은 제목도 알려준다", async () => {
    const saved = await addBook("골목길 경제학: 개정판", { author: "오지훈 지음" });
    const res = await readPhoto();
    expect(res.body.candidates.map((book: { title: string }) => book.title)).toEqual([
      "달빛 서점의 고양이", "골목길 경제학: 개정판", "느리게 걷는 연습",
    ]);
    expect(res.body.candidates[1].isbn).toBe(await isbnOf(saved));
    expect(res.body.notFound).toEqual(["아무도 모르는 책"]);
    expect(readShelf.mock.calls).toEqual([[{ type: "jpg", data: photo }]]);
    expect(await rows("SELECT feature FROM ai_usages")).toEqual([{ feature: "SHELF" }]);
    expect(await drafts()).toEqual([]);
  });

  it("후보는 20권까지이고 같은 책은 한 번만 보여준다", async () => {
    const titles = [];
    for (let i = 10; i < 32; i++) {
      await addBook(`이야기 ${i}`);
      titles.push(`이야기 ${i}`);
    }
    readShelf.mockResolvedValueOnce(["이야기 10", ...titles].map((title) => ({ title, author: null })));
    const { candidates } = (await readPhoto()).body;
    expect(candidates.map((book: { title: string }) => book.title)).toEqual(titles.slice(0, 20));
  });

  it("도서 정보 API가 답하지 않으면 못 찾은 책으로 알려준다", async () => {
    searchBookInfo.mockRejectedValue(new Error("연결 실패"));
    const { candidates, notFound } = (await readPhoto()).body;
    expect([candidates, notFound.length]).toEqual([[], 4]);
    searchBookInfo.mockReset();
  });

  it("사진은 1장이고, 동의하지 않은 회원의 사진은 보내지 않는다", async () => {
    expect((await readPhoto([])).body.code).toBe("IMAGE_REQUIRED");
    expect((await readPhoto([photo, photo])).body.code).toBe("INVALID_IMAGE");
    expect((await readPhoto([Buffer.from("글")])).body.code).toBe("INVALID_IMAGE");
    const [, other] = await join("다른이", false);
    expect((await readPhoto([photo], other)).body.code).toBe("AI_CONSENT_REQUIRED");
    expect((await readPhoto([photo], "")).status).toBe(401);
    expect(readShelf).not.toHaveBeenCalled();
  });

  it("띄어쓰기와 부호가 달라도 찾고, 저자가 맞는 책을 먼저 고른다", () => {
    const book = (title: string, author: string) => ({
      isbn: title + author, title, author, publisher: "", publishedDate: null, listPrice: 1, coverUrl: null,
    });
    const books = [book("별 헤는 밤", "김모두"), book("별 헤는 밤 (큰글자)", "윤동주"), book("나의 별 헤는 밤", "윤동주")];
    expect(pickBook({ title: "별헤는 밤!", author: "윤 동주" }, books)).toBe(books[1]);
    expect(pickBook({ title: "별헤는밤", author: null }, books)).toBe(books[0]);
    expect(pickBook({ title: "헤는 밤", author: "윤동주" }, books)).toBeNull();
    expect(pickBook({ title: "!!", author: null }, books)).toBeNull();
  });
});

describe("판매 준비 목록 (FR-MK-22)", () => {
  it("도서를 담고 뺀다. 이미 담은 도서는 그대로 둔다", async () => {
    const book = await addBook("느린 우체통");
    const isbn = await isbnOf(book);
    expect((await addDraft([MOON, isbn, MOON])).body).toEqual({ added: 2 });
    expect((await addDraft([isbn])).body).toEqual({ added: 0 });
    expect((await drafts()).map((found: { isbn: string }) => found.isbn).sort()).toEqual([MOON, isbn].sort());
    expect((await call("delete", `/api/listing-drafts/${book}`)).status).toBe(204);
    expect((await call("delete", `/api/listing-drafts/${book}`)).body.code).toBe("DRAFT_NOT_FOUND");
    expect(await drafts()).toMatchObject([{ isbn: MOON, title: "달빛 서점의 고양이", listPrice: 16_800 }]);
  });

  it("없는 도서가 있으면 아무것도 담지 않는다", async () => {
    expect((await addDraft([MOON, "9780000000000"])).status).toBe(404);
    for (const isbns of [[], ["123"], Array(21).fill(MOON)]) expect((await addDraft(isbns)).body.code).toBe("INVALID_INPUT");
    expect(await drafts()).toEqual([]);
  });

  it("100권까지 담는다", async () => {
    for (let i = 0; i < 99; i++) {
      await pool.query("INSERT INTO listing_drafts (user_id, book_id) VALUES (?, ?)", [me, await addBook(`책 ${i}`)]);
    }
    expect((await addDraft([MOON])).body).toEqual({ added: 1 });
    expect((await addDraft([MOON])).status).toBe(201);
    expect((await addDraft(["9788900000022"])).body.code).toBe("DRAFT_LIMIT_EXCEEDED");
    expect(await drafts()).toHaveLength(100);
  });

  it("판매 등록을 마치면 목록에서 빠지고, 다른 회원의 목록은 그대로다", async () => {
    const [, other] = await join("다른이");
    await addDraft([MOON]);
    await addDraft([MOON], other);
    await pool.query("UPDATE users SET bank_name = '신한은행', account_number = '110123456789', account_holder = '김회원' WHERE id = ?", [me]);
    const form = request(app).post("/api/member-products").set("Cookie", cookie).attach("images", photo, "책.jpg");
    const values = { isbn: MOON, grade: "GOOD", description: "깨끗해요.", price: "9000", shippingFee: "3000" };
    for (const [name, value] of Object.entries(values)) form.field(name, value);
    expect((await form).status).toBe(201);
    expect(await drafts()).toEqual([]);
    expect(await drafts(other)).toHaveLength(1);
  });

  it("비회원은 쓸 수 없다", async () => {
    expect((await call("get", "/api/listing-drafts", undefined, "")).status).toBe(401);
    expect((await addDraft([MOON], "")).status).toBe(401);
  });
});

describe("AI로 책 찾기 (FR-SC-12)", () => {
  const titles = (res: { body: { books: { title: string }[] } }) => res.body.books.map((book) => book.title);

  it("판매 중이고 예산에 맞는 도서를 이유와 함께 추천한다", async () => {
    const [seller] = await join("판매자");
    const book = await addBook("고양이 산책", { author: "한지우", cover_url: "/cat.jpg" });
    await addNew(book, "ON_SALE", 12_000);
    await addMemberBook(book, { price: 7000, seller_id: seller });
    await addBook("고양이 도감");
    const res = await ask("고양이가 나오는 책, 고양이 이야기", 7000);
    expect(res.body.books).toEqual([
      expect.objectContaining({ id: book, title: "고양이 산책", author: "한지우", lowestPrice: 7000, reason: expect.stringContaining("고양이") }),
    ]);
    expect(titles(await ask("고양이 이야기", 6999))).toEqual([]);
    expect(await rows("SELECT DISTINCT feature FROM ai_usages")).toEqual([{ feature: "SEARCH" }]);
  });

  it("품절, 숨긴 상품, 내가 파는 상품만 있는 도서는 추천하지 않는다", async () => {
    const [seller] = await join("판매자");
    await addNew(await addBook("고양이 품절"), "SOLD_OUT");
    await addMemberBook(await addBook("고양이 숨김"), { status: "HIDDEN", hidden_reason: "사유", seller_id: seller });
    await addMemberBook(await addBook("고양이 내 책"), { seller_id: me });
    expect((await ask("고양이 이야기")).body).toEqual({ books: [] });
    expect(recommendBooks).not.toHaveBeenCalled();
  });

  it("AI가 목록에 없는 책이나 같은 책을 답하면 빼고, 5권까지만 보여준다", async () => {
    const ids: number[] = [];
    for (let i = 1; i <= 6; i++) {
      const id = await addBook(`여행 ${i}`);
      await addNew(id);
      ids.push(id);
    }
    const unsold = await addBook("팔지 않는 책");
    const answer = [ids[0]!, ids[0]!, unsold, 999_999, ...ids.slice(1)].map((id) => ({ id, reason: " 좋아요 " }));
    recommendBooks.mockResolvedValueOnce(answer);
    const { books } = (await ask("여행 책")).body;
    expect(books.map((book: { id: number }) => book.id)).toEqual(ids.slice(0, 5));
    expect(books[0].reason).toBe("좋아요");
  });

  it("AI에는 회원의 글과 도서 정보만 보낸다", async () => {
    const book = await addBook("여행의 기술", { description: "가".repeat(300) });
    await addNew(book);
    await ask(" 여행 책 ");
    expect(recommendBooks.mock.calls).toEqual([
      ["여행 책", [{ id: book, title: "여행의 기술", author: expect.any(String), category: null, description: "가".repeat(200) }], 5],
    ]);
  });

  it("글은 200자까지, 예산은 1원부터이다. 연락처가 든 글은 보내지 않는다", async () => {
    await addNew(await addBook("여행"));
    expect((await ask("가".repeat(200))).status).toBe(200);
    for (const [wish, budget] of [["가".repeat(201), 1], [" ", 1], ["여행", 0], ["여행", 1.5], ["여행", "9000"]]) {
      expect((await ask(wish, budget)).body.code).toBe("INVALID_INPUT");
    }
    const before = recommendBooks.mock.calls.length;
    expect((await ask("여행 책을 010-1234-5678로 알려줘")).body.code).toBe("CONTACT_NOT_ALLOWED");
    expect(recommendBooks.mock.calls.length).toBe(before);
    expect((await ask("여행", 9000, "")).status).toBe(401);
  });

  it("AI가 답하지 못하면 503이고 횟수를 되돌린다", async () => {
    await addNew(await addBook("여행"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await ask("AI-FAIL")).status).toBe(503);
    expect(await rows("SELECT id FROM ai_usages")).toEqual([]);
    log.mockRestore();
  });
});
