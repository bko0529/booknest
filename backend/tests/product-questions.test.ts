import bcrypt from "bcrypt";
import type { RowDataPacket } from "mysql2";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.ts";
import { pool, withTransaction } from "../src/db.ts";
import { maskNickname } from "../src/modules/product-questions/product-questions.service.ts";
import { insertUser } from "../src/modules/users/users.repository.ts";
import { addBook, addMemberBook, addNew, insert, resetDb } from "./book-fixtures.ts";

const password = "Test1234!";
const passwordHash = await bcrypt.hash(password, 4);

let count = 0;
let seller: number;
let sellerCookie: string;
let me: number;
let cookie: string;
let other: string;
let admin: string;
let book: number;
let product: number;

const rows = async (sql: string, values: unknown[] = []) => (await pool.query<RowDataPacket[]>(sql, values))[0];
const notices = () => rows("SELECT user_id AS userId, title, content, link_path AS linkPath FROM notifications ORDER BY id");
const setStatus = (status: string) =>
  pool.query("UPDATE products SET status = ?, hidden_reason = IF(? = 'HIDDEN', '사유', NULL) WHERE id = ?", [status, status, product]);

async function join(nickname: string, role: "USER" | "ADMIN" = "USER"): Promise<[number, string]> {
  const n = ++count;
  const email = `question${n}@example.com`;
  const id = await withTransaction((conn) =>
    insertUser(conn, {
      email, passwordHash, name: "김회원", nickname, phone: `0106${String(n).padStart(7, "0")}`,
      birthDate: "2000-01-02", role, pointBalance: 0,
    }),
  );
  const res = await request(app).post("/api/auth/login").send({ email, password });
  return [id, res.headers["set-cookie"]![0]!.split(";")[0]!];
}

const list = (who = "", id = product, page = 1) =>
  request(app).get(`/api/products/${id}/questions?page=${page}`).set("Cookie", who);
const ask = (question: unknown = "밑줄이 있나요?", who = cookie, id = product) =>
  request(app).post(`/api/products/${id}/questions`).set("Cookie", who).send({ question });
const answer = (id: number, text: unknown = "없습니다.", who = sellerCookie) =>
  request(app).post(`/api/product-questions/${id}/answer`).set("Cookie", who).send({ answer: text });
const remove = (id: number, who = cookie) => request(app).delete(`/api/product-questions/${id}`).set("Cookie", who);
const removeByAdmin = (id: number, who = admin) => request(app).delete(`/api/admin/product-questions/${id}`).set("Cookie", who);

beforeEach(async () => {
  await resetDb();
  [seller, sellerCookie] = await join("책방주인");
  [me, cookie] = await join("궁금이");
  [, other] = await join("다른이");
  [, admin] = await join("관리자", "ADMIN");
  book = await addBook("달빛 서점");
  product = await addMemberBook(book, { seller_id: seller });
});

afterAll(() => pool.end());

describe("질문 목록", () => {
  it("비회원도 볼 수 있고, 닉네임은 일부 가리며 회원 번호는 보내지 않는다", async () => {
    const { id } = (await ask()).body;
    const { status, body } = await list();
    expect(status).toBe(200);
    expect(body).toEqual({
      product: {
        id: product, bookId: book, title: "달빛 서점", coverUrl: null, grade: "GOOD", price: 9000, shippingFee: 3000,
        status: "ON_SALE", sellerId: seller, sellerNickname: "책방주인",
      },
      questions: [
        {
          id, nickname: "궁***", question: "밑줄이 있나요?", answer: null, answeredAt: null,
          createdAt: expect.any(String), isMine: false,
        },
      ],
      total: 1, page: 1, pageSize: 20,
    });
  });

  it("질문한 회원에게만 내 질문이라고 알려준다", async () => {
    await ask();
    expect((await list(cookie)).body.questions[0].isMine).toBe(true);
    expect((await list(other)).body.questions[0].isMine).toBe(false);
    // 만료된 로그인이면 비회원으로 본다.
    expect((await list("session=wrong")).body.questions[0].isMine).toBe(false);
  });

  it("최근 질문부터 20개씩 나눠 보여준다", async () => {
    for (let i = 1; i <= 21; i++) await insert("product_questions", { product_id: product, user_id: me, question: `질문 ${i}` });
    const first = (await list()).body;
    expect(first.total).toBe(21);
    expect(first.questions).toHaveLength(20);
    expect(first.questions[0].question).toBe("질문 21");
    expect((await list("", product, 2)).body.questions.map((q: { question: string }) => q.question)).toEqual(["질문 1"]);
  });

  it("탈퇴한 회원은 탈퇴한 회원으로 보여준다", async () => {
    await ask();
    await pool.query("UPDATE users SET status = 'WITHDRAWN' WHERE id IN (?)", [[me, seller]]);
    const { body } = await list();
    expect(body.product.sellerNickname).toBe("탈퇴한 회원");
    expect(body.questions[0].nickname).toBe("탈퇴한 회원");
  });

  it("팔린 상품의 질문은 볼 수 있고, 숨기거나 삭제한 상품과 다른 유형의 상품은 볼 수 없다", async () => {
    for (const status of ["HELD", "SOLD"]) {
      await setStatus(status);
      expect((await list()).status).toBe(200);
    }
    for (const status of ["HIDDEN", "DELETED"]) {
      await setStatus(status);
      expect((await list()).status).toBe(404);
    }
    expect((await list("", await addNew(book))).status).toBe(404);
    expect((await list("", 999_999)).body.code).toBe("PRODUCT_NOT_FOUND");
  });

  it("도서 상세와 내 상점에 질문 수를 돌려준다", async () => {
    const { id } = (await ask()).body;
    await ask("얼룩이 있나요?");
    await answer(id);
    expect((await request(app).get(`/api/books/${book}`)).body.memberProducts[0].questionCount).toBe(2);
    const shop = await request(app).get("/api/member-products").set("Cookie", sellerCookie);
    expect(shop.body.products[0]).toMatchObject({ questionCount: 2, waitingQuestionCount: 1 });
  });

  it.each([["궁금이", "궁***"], ["책", "책***"], ["😀웃음", "😀***"]])("%s → %s", (nickname, masked) =>
    expect(maskNickname(nickname)).toBe(masked),
  );
});

describe("질문 등록", () => {
  it("등록하면 판매 회원에게 알린다", async () => {
    expect((await ask()).status).toBe(201);
    expect(await notices()).toEqual([
      {
        userId: seller, title: "상품 질문 등록",
        content: "「달빛 서점」 상품에 질문이 올라왔습니다. 답변을 남겨 주세요.", linkPath: `/products/${product}/questions`,
      },
    ]);
  });

  it("로그인해야 하고, 내 상품에는 질문할 수 없다", async () => {
    expect((await ask("질문", "")).status).toBe(401);
    const res = await ask("질문", sellerCookie);
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("OWN_PRODUCT");
  });

  it("판매 중인 회원 중고에만 질문할 수 있다", async () => {
    for (const [status, code] of [["HELD", 409], ["SOLD", 409], ["HIDDEN", 404], ["DELETED", 404]] as const) {
      await setStatus(status);
      expect((await ask()).status).toBe(code);
    }
    expect((await ask("질문", cookie, await addNew(book))).status).toBe(404);
    expect(await rows("SELECT id FROM product_questions")).toEqual([]);
  });

  it("1자부터 300자까지 입력할 수 있다", async () => {
    expect((await ask("가".repeat(300))).status).toBe(201);
    for (const question of ["가".repeat(301), "  ", null, 3]) expect((await ask(question)).status).toBe(400);
  });

  it("연락처가 있으면 등록하지 않는다", async () => {
    const res = await ask("010 1234 5678로 연락 주세요");
    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      code: "CONTACT_NOT_ALLOWED", message: "질문에 전화번호를 적을 수 없습니다. 지우고 다시 등록해 주세요.",
    });
    expect(await rows("SELECT id FROM product_questions")).toEqual([]);
  });
});

describe("답변 등록", () => {
  let id: number;
  beforeEach(async () => {
    id = (await ask()).body.id;
    await pool.query("DELETE FROM notifications");
  });

  it("답변하면 질문한 회원에게 알린다", async () => {
    expect((await answer(id)).status).toBe(201);
    expect((await list()).body.questions[0]).toMatchObject({ answer: "없습니다.", answeredAt: expect.any(String) });
    expect(await notices()).toEqual([
      {
        userId: me, title: "상품 답변 등록",
        content: "「달빛 서점」 상품에 남긴 질문에 답변이 올라왔습니다.", linkPath: `/products/${product}/questions`,
      },
    ]);
  });

  it("한 번만 답변할 수 있다", async () => {
    const results = await Promise.all([answer(id, "하나"), answer(id, "둘")]);
    expect(results.map((res) => res.status).sort()).toEqual([201, 409]);
    expect((await answer(id)).body.code).toBe("ALREADY_ANSWERED");
    expect(await notices()).toHaveLength(1);
  });

  it("상품을 판매하는 회원만 답변할 수 있다", async () => {
    for (const who of [cookie, other, admin]) expect((await answer(id, "답", who)).body.code).toBe("SELLER_ONLY");
    expect((await answer(id, "답", "")).status).toBe(401);
    expect((await answer(999_999)).status).toBe(404);
  });

  it("300자까지 입력할 수 있고, 연락처는 적을 수 없다", async () => {
    expect((await answer(id, "가".repeat(301))).status).toBe(400);
    expect((await answer(id, " ")).status).toBe(400);
    expect((await answer(id, "신한 110-123-456789")).body.message).toContain("답변에 계좌번호를");
    expect((await answer(id, "가".repeat(300))).status).toBe(201);
  });

  it("숨긴 상품의 질문에는 답변할 수 없다", async () => {
    await setStatus("HIDDEN");
    expect((await answer(id)).status).toBe(404);
  });
});

describe("질문 삭제", () => {
  let id: number;
  beforeEach(async () => {
    id = (await ask()).body.id;
  });

  it("답변이 등록되기 전에만 내 질문을 삭제할 수 있다", async () => {
    expect((await remove(id, other)).status).toBe(404);
    expect((await remove(id, sellerCookie)).status).toBe(404);
    expect((await remove(id)).status).toBe(204);
    expect((await remove(id)).status).toBe(404);

    const answered = (await ask()).body.id;
    await answer(answered);
    const res = await remove(answered);
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("ALREADY_ANSWERED");
  });

  it("관리자는 답변이 있어도 삭제할 수 있다", async () => {
    await answer(id);
    expect((await removeByAdmin(id, cookie)).status).toBe(403);
    expect((await removeByAdmin(id)).status).toBe(204);
    expect((await removeByAdmin(id)).status).toBe(404);
    expect((await list()).body.total).toBe(0);
  });
});
