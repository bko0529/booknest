import bcrypt from "bcrypt";
import type { RowDataPacket } from "mysql2";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.ts";
import { pool, withTransaction } from "../src/db.ts";
import { insertUser } from "../src/modules/users/users.repository.ts";

const password = "Test1234!";
const passwordHash = await bcrypt.hash(password, 4);
const isbn = "9788900000039"; // 모의 API에 있는 정가 19,000원 책
let admin: string;
let member: string;
let categoryId: number;

async function rows(sql: string): Promise<RowDataPacket[]> {
  const [result] = await pool.query<RowDataPacket[]>(sql);
  return result;
}

async function loginAs(role: "USER" | "ADMIN", phone: string): Promise<string> {
  const email = `${role.toLowerCase()}@example.com`;
  await withTransaction((conn) =>
    insertUser(conn, {
      email, passwordHash, name: "김독서", nickname: role, phone, birthDate: "2000-01-02", role, pointBalance: 0,
    }),
  );
  const res = await request(app).post("/api/auth/login").send({ email, password });
  return res.headers["set-cookie"]![0]!.split(";")[0]!;
}

const book = () => ({
  isbn, title: "골목길 경제학", author: "오지훈", publisher: "모의출판", publishedDate: "2023-09-01", categoryId,
  coverUrl: "/covers/sample.svg", listPrice: 19000, price: 17100, description: "책 소개", toc: "1장", stock: 10,
});
const lookUp = (value: string, cookie = admin) =>
  request(app).get(`/api/admin/book-infos/${value}`).set("Cookie", cookie);
const register = (changes: object = {}, cookie = admin) =>
  request(app).post("/api/admin/books").set("Cookie", cookie).send({ ...book(), ...changes });

beforeEach(async () => {
  for (const table of ["products", "books", "sessions", "point_histories", "user_agreements", "users"]) {
    await pool.query(`DELETE FROM ${table}`);
  }
  admin = await loginAs("ADMIN", "01011112222");
  member = await loginAs("USER", "01033334444");
  categoryId = (await rows("SELECT id FROM categories WHERE name = '경제·경영'"))[0]!.id;
});

afterAll(() => pool.end());

describe("관리자 권한 확인", () => {
  it("로그인하지 않으면 401, 회원이면 403을 돌려준다", async () => {
    expect((await lookUp(isbn, "session=wrong")).status).toBe(401);
    expect((await register({}, "session=wrong")).status).toBe(401);
    expect((await lookUp(isbn, member)).body.code).toBe("ADMIN_ONLY");
    const res = await register({}, member);
    expect(res.status).toBe(403);
    expect(await rows("SELECT id FROM books")).toHaveLength(0);
    expect((await request(app).get("/api/admin/none").set("Cookie", member)).status).toBe(403);
  });

  it("카테고리는 누구나 볼 수 있다", async () => {
    const res = await request(app).get("/api/categories");
    expect(res.status).toBe(200);
    expect(res.body.categories).toContainEqual({ id: categoryId, name: "경제·경영" });
  });
});

describe("ISBN으로 도서 정보 조회 (FR-ES-03)", () => {
  it("기본 정보를 돌려준다", async () => {
    const res = await lookUp(isbn);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      isbn, title: "골목길 경제학", author: "오지훈", publisher: "모의출판", publishedDate: "2023-09-01",
      listPrice: 19000, coverUrl: "/covers/sample.svg", categoryId: null, description: null, toc: null,
    });
  });

  it.each(["978890000003", "97889000000390", "978890000003X", "978-890000003"])(
    "13자리 숫자가 아닌 %s는 거절한다",
    async (value) => expect((await lookUp(value)).body.code).toBe("INVALID_INPUT"),
  );

  it("일치하는 도서가 없으면 404, API 연결에 실패하면 503을 돌려준다", async () => {
    const res = await lookUp("9788900000091");
    expect(res.status).toBe(404);
    expect(res.body.code).toBe("BOOK_INFO_NOT_FOUND");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await lookUp("9788900009999")).status).toBe(503);
    log.mockRestore();
  });

  it("이미 새 책으로 등록했으면 409를 돌려준다", async () => {
    await register();
    expect((await lookUp(isbn)).body.code).toBe("BOOK_ALREADY_REGISTERED");
  });

  it("도서 정보만 있으면 저장된 내용을 쓰고 빠진 내용을 채운다", async () => {
    await pool.query(
      "INSERT INTO books (isbn, title, author, publisher, list_price) VALUES (?, '저장된 제목', '저자', '출판사', 18000)",
      [isbn],
    );
    expect((await lookUp(isbn)).body).toMatchObject({
      title: "저장된 제목", listPrice: 18000, publishedDate: "2023-09-01", coverUrl: "/covers/sample.svg",
    });
  });
});

describe("도서 등록 (FR-MF-01)", () => {
  it("도서와 새 책 상품을 만든다", async () => {
    const res = await register();
    expect(res.status).toBe(201);
    const [saved] = await rows("SELECT id, title, category_id, toc FROM books");
    expect(res.body).toEqual({ id: saved!.id });
    expect(saved).toMatchObject({ title: "골목길 경제학", category_id: categoryId, toc: "1장" });
    expect(await rows("SELECT book_id, type, price, stock, status FROM products")).toEqual([
      { book_id: saved!.id, type: "NEW", price: 17100, stock: 10, status: "ON_SALE" },
    ]);
  });

  it("재고 0권으로 등록하면 품절이 된다", async () => {
    expect((await register({ stock: 0 })).status).toBe(201);
    expect((await rows("SELECT status FROM products"))[0]?.status).toBe("SOLD_OUT");
  });

  it.each([
    [19000, 17099, 400],
    [19000, 17100, 201],
    [19000, 19000, 201],
    [19000, 19001, 400],
    // 90%가 딱 떨어지지 않으면 올림한다. 13,005원의 90%는 11,704.5원이다.
    [13005, 11704, 400],
    [13005, 11705, 201],
  ])("정가 %i원, 판매가 %i원이면 %i", async (listPrice, price, status) => {
    const res = await register({ listPrice, price });
    expect(res.status).toBe(status);
    if (status === 400) expect(res.body.code).toBe("PRICE_OUT_OF_RANGE");
  });

  it.each([
    "isbn", "title", "author", "publisher", "publishedDate", "categoryId", "coverUrl", "listPrice", "price",
    "description", "stock",
  ])("필수 항목 %s가 없으면 거절한다", async (field) => {
    expect((await register({ [field]: undefined })).body.code).toBe("INVALID_INPUT");
    expect((await register({ [field]: "" })).body.code).toBe("INVALID_INPUT");
  });

  it("목차는 없어도 되고, 잘못된 값은 거절한다", async () => {
    for (const changes of [{ stock: -1 }, { price: 17100.5 }, { coverUrl: "javascript:alert(1)" }, { coverUrl: "//x.com/a" }]) {
      expect((await register(changes)).body.code).toBe("INVALID_INPUT");
    }
    expect((await register({ categoryId: 999999 })).body.code).toBe("INVALID_CATEGORY");
    expect((await register({ toc: "" })).status).toBe(201);
    expect((await rows("SELECT toc FROM books"))[0]?.toc).toBeNull();
  });

  it.each(["ON_SALE", "SOLD_OUT", "STOPPED"])("상태가 %s인 새 책이 있으면 거절하고 기존 정보를 지킨다", async (status) => {
    await register();
    await pool.query("UPDATE products SET status = ?", [status]);
    const res = await register({ title: "바뀐 제목" });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("BOOK_ALREADY_REGISTERED");
    expect(await rows("SELECT title FROM books")).toEqual([{ title: "골목길 경제학" }]);
  });

  it("같은 ISBN을 동시에 등록해도 하나만 성공한다", async () => {
    const results = await Promise.all([register(), register(), register()]);
    expect(results.map((res) => res.status).sort()).toEqual([201, 409, 409]);
    expect(await rows("SELECT id FROM products")).toHaveLength(1);
  });

  it("도서 정보만 있으면 그 도서에 새 책을 등록한다", async () => {
    await pool.query(
      "INSERT INTO books (isbn, title, author, publisher, list_price, toc) VALUES (?, '제목', '저자', '출판사', 19000, '기존 목차')",
      [isbn],
    );
    const [before] = await rows("SELECT id FROM books");
    expect((await register({ toc: null })).body.id).toBe(before!.id);
    expect(await rows("SELECT id, category_id, description, toc FROM books")).toEqual([
      { id: before!.id, category_id: categoryId, description: "책 소개", toc: "기존 목차" },
    ]);
  });

  it("삭제한 새 책을 같은 내용으로 다시 등록하면 기존 상품을 되살린다", async () => {
    const first = await register();
    const [before] = await rows("SELECT id FROM products");
    await pool.query("UPDATE products SET status = 'DELETED', stock = 0");
    const again = await register();
    expect(again.status).toBe(201);
    expect(again.body.id).toBe(first.body.id);
    expect(await rows("SELECT id, price, stock, status FROM products")).toEqual([
      { id: before!.id, price: 17100, stock: 10, status: "ON_SALE" },
    ]);
  });
});
