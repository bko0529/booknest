import bcrypt from "bcrypt";
import request from "supertest";
import { afterAll, beforeEach, expect, it } from "vitest";
import { app } from "../src/app.ts";
import { pool, withTransaction } from "../src/db.ts";
import { insertUser } from "../src/modules/users/users.repository.ts";
import { addBook, addMemberBook, addNew, resetDb } from "./book-fixtures.ts";
import { jpg } from "./photos.ts";

// 앱 화면이 부르는 순서대로, 쿠키 없이 앱 토큰만으로 조합 찾기, 질문, 신고, 문의를 쓴다.
// 자세한 규칙은 cart-combinations, product-questions, product-reports, support 테스트에서 확인한다.
const password = "Test1234!";
const passwordHash = await bcrypt.hash(password, 4);
type User = { id: number; token: string };
let count = 0;
let seller: User;
let buyer: User;

const send = (method: "get" | "post" | "delete", path: string, who?: User, body?: object) => {
  const req = request(app)[method](path);
  if (who) req.set("Authorization", `Bearer ${who.token}`);
  return req.send(body);
};
const sendForm = (method: "post" | "put", path: string, fields: Record<string, string>) =>
  request(app)[method](path).set("Authorization", `Bearer ${buyer.token}`).field(fields)
    .attach("images", jpg, { filename: "photo", contentType: "image/jpeg" });

async function join(nickname: string): Promise<User> {
  const email = `appsupport${++count}@example.com`;
  const phone = `0108${String(count).padStart(7, "0")}`;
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

it("장바구니에서 제일 싼 조합을 찾아 바꾼다 (FR-OR-11)", async () => {
  const newIds: number[] = [];
  const usedIds: number[] = [];
  for (const title of ["달빛 서점", "바다 서점"]) {
    const bookId = await addBook(title);
    newIds.push(await addNew(bookId));
    usedIds.push(await addMemberBook(bookId, { seller_id: seller.id, price: 5000, shipping_fee: 0 }));
  }
  for (const productId of newIds) await send("post", "/api/cart-items", buyer, { productId, quantity: 1 });
  const found = (await send("get", `/api/cart-combinations?selected=${newIds}&types=NEW,MEMBER&minGrade=FAIR`, buyer)).body;
  expect(found.isBetter).toBe(true);
  const items = found.best.groups.flatMap((group: { items: { productId: number; price: number }[] }) =>
    group.items.map(({ productId, price }) => ({ productId, price })),
  );
  expect(items).toHaveLength(2);
  expect(items).toEqual(expect.arrayContaining(usedIds.map((productId) => ({ productId, price: 5000 }))));
  const applied = await send("post", "/api/cart-combinations", buyer, { items, totalAmount: found.best.totalAmount });
  expect(applied.status).toBe(204);
  const cart = (await send("get", "/api/cart-items", buyer)).body;
  expect(cart.groups).toMatchObject([{ sellerId: seller.id, items: [{ price: 5000 }, { price: 5000 }] }]);
});

it("판매자의 다른 책을 보고, 질문하고 답을 받고, 신고한다 (FR-SC-09, FR-MK-12, FR-MK-18)", async () => {
  const productId = await addMemberBook(await addBook("달빛 서점"), { seller_id: seller.id });
  expect((await send("get", `/api/sellers/${seller.id}?page=1`)).body).toMatchObject({ nickname: "책방주인", products: [{ id: productId }] });

  const path = `/api/products/${productId}/questions`;
  expect((await send("post", path, buyer, { question: "낙서가 있나요?" })).status).toBe(201);
  const read = async (who?: User) => (await send("get", `${path}?page=1`, who)).body.questions[0];
  expect(await read()).toMatchObject({ isMine: false, answer: null });
  expect(await read(buyer)).toMatchObject({ isMine: true, answer: null });
  const { id } = await read(seller);
  expect((await send("post", `/api/product-questions/${id}/answer`, seller, { answer: "없습니다." })).status).toBe(201);
  expect(await read(buyer)).toMatchObject({ answer: "없습니다." });
  expect((await send("delete", `/api/product-questions/${id}`, buyer)).body.code).toBe("ALREADY_ANSWERED");

  const report = { reason: "FALSE_INFO", detail: "다른 책 사진입니다." };
  expect((await send("post", `/api/products/${productId}/reports`, buyer, report)).status).toBe(201);
  expect((await send("post", `/api/products/${productId}/reports`, buyer, report)).body.code).toBe("ALREADY_REPORTED");
});

it("사진과 함께 문의하고 고치고 지운다 (FR-CS-01, FR-CS-02, FR-CS-03)", async () => {
  expect((await send("get", "/api/faqs")).status).toBe(200);
  expect((await send("get", "/api/inquiry-targets", buyer)).body).toEqual({ orderItems: [], buybacks: [] });
  const fields = { category: "ETC", title: "궁금해요", content: "첫 줄\n둘째 줄" };
  const created = await sendForm("post", "/api/inquiries", { ...fields, orderItemId: "" });
  expect(created.status).toBe(201);
  const path = `/api/inquiries/${created.body.id}`;
  const { imageUrls } = (await send("get", path, buyer)).body;
  expect((await send("get", imageUrls[0], buyer)).status).toBe(200);
  expect((await send("get", imageUrls[0], seller)).status).toBe(404);

  expect((await sendForm("put", path, { ...fields, title: "고친 제목", keepImageUrls: imageUrls[0] })).status).toBe(204);
  const edited = (await send("get", path, buyer)).body;
  expect([edited.title, edited.content, edited.imageUrls.length]).toEqual(["고친 제목", fields.content, 2]);
  expect((await send("get", "/api/inquiries?page=1", buyer)).body).toMatchObject({ total: 1, inquiries: [{ title: "고친 제목" }] });
  expect((await send("delete", path, buyer)).status).toBe(204);
  expect((await send("get", path, buyer)).status).toBe(404);
});
