import bcrypt from "bcrypt";
import request from "supertest";
import { afterAll, beforeEach, expect, it } from "vitest";
import { app } from "../src/app.ts";
import { pool, withTransaction } from "../src/db.ts";
import { insertUser } from "../src/modules/users/users.repository.ts";
import { addBook, addMemberBook, resetDb } from "./book-fixtures.ts";

// 앱 화면이 부르는 순서대로, 쿠키 없이 앱 토큰만으로 가격 제안과 AI 도우미를 쓴다.
// 자세한 규칙은 price-offers, ai-photos, ai-books 테스트에서 확인한다.
const password = "Test1234!";
const passwordHash = await bcrypt.hash(password, 4);
// 모의 AI는 크기를 5로 나눈 나머지가 1이면 등급을 '상'으로 답한다.
const photo = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(97, 1)]);
const MOON = "9788900000015";
type User = { id: number; token: string };
let count = 0;
let seller: User;
let buyer: User;

const send = (method: "get" | "post" | "put" | "delete", path: string, who: User, body?: object) =>
  request(app)[method](path).set("Authorization", `Bearer ${who.token}`).send(body);
const sendPhoto = (path: string, who: User) =>
  request(app).post(path).set("Authorization", `Bearer ${who.token}`).attach("images", photo, { filename: "photo.jpg", contentType: "image/jpeg" });

async function join(nickname: string): Promise<User> {
  const email = `appoffer${++count}@example.com`;
  const phone = `0109${String(count).padStart(7, "0")}`;
  const id = await withTransaction((conn) =>
    insertUser(conn, { email, passwordHash, name: "김회원", nickname, phone, birthDate: "2000-01-02", role: "USER", pointBalance: 0 }),
  );
  return { id, token: (await request(app).post("/api/auth/login").send({ email, password, client: "APP" })).body.token };
}

beforeEach(async () => {
  await resetDb();
  seller = await join("책방주인");
  buyer = await join("책읽는이");
});
afterAll(() => pool.end());

it("가격을 제안하고, 판매 회원이 수락하면 그 가격으로 구매 화면이 열린다 (FR-MK-17)", async () => {
  const bookId = await addBook("달빛 서점");
  const productId = await addMemberBook(bookId, { seller_id: seller.id, price: 10_000, accepts_offers: 1 });
  const mine = async () => (await send("get", `/api/price-offers?bookId=${bookId}`, buyer)).body.offers;
  expect(await mine()).toEqual([]);
  expect((await send("post", `/api/products/${productId}/offers`, buyer, { price: 7000 })).status).toBe(201);
  expect(await mine()).toMatchObject([{ productId, price: 7000, status: "WAITING", count: 1 }]);

  const { offers, total } = (await send("get", "/api/price-offers/received?page=1", seller)).body;
  expect([offers.length, total]).toEqual([1, 1]);
  expect((await send("post", `/api/price-offers/${offers[0].id}/accept`, buyer, {})).status).not.toBe(204);
  expect((await send("post", `/api/price-offers/${offers[0].id}/accept`, seller, {})).status).toBe(204);
  expect(await mine()).toMatchObject([{ status: "ACCEPTED" }]);
});

it("동의한 뒤 사진으로 등급, 설명, 책장의 책을 묻는다 (FR-ES-09, FR-MK-20, FR-MK-21, FR-MK-22)", async () => {
  expect((await sendPhoto("/api/ai-grades", seller)).body.code).toBe("AI_CONSENT_REQUIRED");
  const term = (await send("get", "/api/users/me/ai-consent", seller)).body;
  expect((await send("put", "/api/users/me/ai-consent", seller, { version: term.version })).status).toBe(204);
  expect((await sendPhoto("/api/ai-grades", seller)).body.suggestion).toMatchObject({ grade: "GOOD" });
  expect((await sendPhoto("/api/ai-descriptions", seller)).body.description).toEqual(expect.any(String));
  const { candidates } = (await sendPhoto("/api/shelf-photos", seller)).body;
  expect(candidates.map(({ isbn }: { isbn: string }) => isbn)).toContain(MOON);

  expect((await send("post", "/api/listing-drafts", seller, { isbns: [MOON] })).body).toEqual({ added: 1 });
  const { books } = (await send("get", "/api/listing-drafts", seller)).body;
  expect(books).toMatchObject([{ isbn: MOON, listPrice: expect.any(Number) }]);
  expect((await send("delete", `/api/listing-drafts/${books[0].bookId}`, buyer)).status).not.toBe(204);
  expect((await send("delete", `/api/listing-drafts/${books[0].bookId}`, seller)).status).toBe(204);
});

it("취향과 예산으로 책을 추천받는다 (FR-SC-12)", async () => {
  const bookId = await addBook("달빛 서점");
  await addMemberBook(bookId, { seller_id: seller.id, price: 10_000 });
  const ask = () => send("post", "/api/book-recommendations", buyer, { wish: "달빛 아래에서", budget: 20_000 });
  expect((await ask()).body.code).toBe("AI_CONSENT_REQUIRED");
  await send("put", "/api/users/me/ai-consent", buyer, { version: "1.0" });
  expect((await ask()).body.books).toMatchObject([{ id: bookId, lowestPrice: 10_000, reason: expect.any(String) }]);
});
