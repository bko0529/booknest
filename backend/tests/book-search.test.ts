import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.ts";
import { pool } from "../src/db.ts";
import { addBook, addBuybackBook, addMemberBook, addNew, resetDb, sell } from "./book-fixtures.ts";

const search = (params: object = {}) => request(app).get("/api/books").query(params);

async function titles(params: object = {}): Promise<string[]> {
  const res = await search(params);
  expect(res.status).toBe(200);
  expect(res.body.total).toBe(res.body.books.length);
  return res.body.books.map((book: { title: string }) => book.title);
}

beforeEach(resetDb);
afterAll(() => pool.end());

describe("도서 검색 (FR-SC-02)", () => {
  it("도서마다 새 책 가격, 중고 최저가, 유형별 중고 수, 평점을 돌려준다", async () => {
    const id = await addBook("달빛 서점", { rating_avg: 4.25, review_count: 4 });
    await addNew(id);
    await addMemberBook(id, { price: 9000 });
    await addMemberBook(id, { price: 8000 });
    await addMemberBook(id, { price: 1000, status: "SOLD" });
    await addBuybackBook(id, { price: 8500 });
    expect((await search({ query: "달빛" })).body).toEqual({
      books: [{
        id, title: "달빛 서점", author: "저자", publisher: "출판사", coverUrl: null, newPrice: 18000,
        newStatus: "ON_SALE", usedLowestPrice: 8000, buybackCount: 1, memberCount: 2, ratingAvg: 4.25, reviewCount: 4,
      }],
      total: 1, page: 1, pageSize: 20,
    });
  });

  it("제목, 저자, 출판사, ISBN으로 찾고 띄어쓰기와 대소문자가 달라도 찾는다", async () => {
    await addNew(await addBook("처음 만나는 SQL", { author: "박 도현", publisher: "모의출판", isbn: "9788900000022" }));
    await addNew(await addBook("다른 책"));
    for (const query of ["처음", "처음만나는", "sql", "SQL 처음", "박도현", "모의 출판", "박도현 sql", "9788900000022", "978-89-0000-002-2"]) {
      expect(await titles({ query }), query).toEqual(["처음 만나는 SQL"]);
    }
    for (const query of ["없는 책", "처음 다른", "%", "_", "' OR 1=1 --"]) expect(await titles({ query }), query).toEqual([]);
    expect(await titles()).toHaveLength(2);
  });

  it("판매 중지된 새 책과 팔린 중고는 빼고, 판매 중인 중고가 있으면 도서를 보여준다", async () => {
    await addNew(await addBook("중지"), "STOPPED");
    await addNew(await addBook("삭제"), "DELETED");
    const sold = await addBook("팔림");
    for (const status of ["SOLD", "HELD", "DELETED"]) await addMemberBook(sold, { status });
    await addBook("상품 없음");
    const used = await addBook("중고만");
    await addNew(used, "STOPPED");
    await addMemberBook(used);
    const { body } = await search();
    expect(body.total).toBe(1);
    expect(body.books[0]).toMatchObject({ title: "중고만", newPrice: null, newStatus: null, usedLowestPrice: 9000 });
  });

  it("20권씩 나눈다", async () => {
    for (let i = 0; i < 21; i++) await addNew(await addBook(`책 ${i}`));
    const first = (await search()).body;
    const second = (await search({ page: 2 })).body;
    expect([first.total, first.books.length, second.books.length]).toEqual([21, 20, 1]);
    expect(new Set([...first.books, ...second.books].map((book) => book.id)).size).toBe(21);
  });
});

describe("필터링 (FR-SC-03)", () => {
  beforeEach(async () => {
    const [novel] = (await pool.query("SELECT id FROM categories WHERE name = '소설'"))[0] as { id: number }[];
    const a = await addBook("가", { category_id: novel!.id });
    await addNew(a, "ON_SALE", 18000);
    await addMemberBook(a, { price: 9000, grade: "FAIR" });
    const b = await addBook("나");
    await addNew(b, "SOLD_OUT", 10000);
    await addBuybackBook(b, { price: 12000, grade: "BEST" });
    await addNew(await addBook("다"), "SOLD_OUT", 15000);
  });

  it.each([
    [{ minPrice: 9000, maxPrice: 9000 }, ["가"]],
    [{ minPrice: 9001, maxPrice: 9999 }, []],
    [{ maxPrice: 10000 }, ["나", "가"]],
    [{ minPrice: 18000 }, ["가"]],
    [{ minPrice: 18001 }, []],
    [{ types: "NEW" }, ["다", "나", "가"]],
    [{ types: "BUYBACK" }, ["나"]],
    [{ types: ["BUYBACK", "MEMBER"] }, ["나", "가"]],
    [{ grades: "BEST" }, ["나"]],
    [{ grades: ["BEST", "FAIR"] }, ["나", "가"]],
    [{ grades: "GOOD" }, []],
    [{ excludeSoldOut: "true" }, ["나", "가"]],
    [{ excludeSoldOut: "true", types: "NEW" }, ["가"]],
    // 한 상품이 모든 조건을 만족해야 한다.
    [{ types: "MEMBER", minPrice: 15000 }, []],
    [{ types: "NEW", grades: "FAIR" }, []],
    [{ grades: "BEST", maxPrice: 10000 }, []],
    [{ query: "가", types: "BUYBACK" }, []],
    // 화면에서 비워 둔 칸
    [{ query: "", categoryId: "", minPrice: "", maxPrice: "", types: "", sort: "" }, ["다", "나", "가"]],
  ])("%j → %j", async (params, expected) => {
    expect(await titles(params)).toEqual(expected);
  });

  it("카테고리로 거른다", async () => {
    const { categories } = (await request(app).get("/api/categories")).body;
    const id = (name: string) => categories.find((category: { name: string }) => category.name === name).id;
    expect(await titles({ categoryId: id("소설") })).toEqual(["가"]);
    expect(await titles({ categoryId: id("역사") })).toEqual([]);
  });

  it("최소 가격이 최대 가격보다 크거나 값이 잘못되면 400을 돌려준다", async () => {
    const res = await search({ minPrice: 10001, maxPrice: 10000 });
    expect(res.status).toBe(400);
    expect(res.body.message).toBe("최소 가격은 최대 가격보다 클 수 없습니다.");
    for (const bad of [
      { minPrice: "-1" }, { maxPrice: "만원" }, { types: "HELD" }, { grades: ["BEST", "x"] }, { sort: "id" },
      { categoryId: "x" }, { query: "가".repeat(101) }, { query: ["가", "나"] },
    ]) {
      expect((await search(bad)).status, JSON.stringify(bad)).toBe(400);
    }
  });
});

describe("정렬 (FR-SC-04)", () => {
  it("정확도순은 같은 제목, 앞부분이 같은 제목, 제목에 든 것, 저자 순서이다", async () => {
    await addNew(await addBook("고양이"));
    await addNew(await addBook("고양이 키우기"));
    await addNew(await addBook("달빛 고양이"));
    await addNew(await addBook("바다", { author: "고양이" }));
    expect(await titles({ query: "고양이" })).toEqual(["고양이", "고양이 키우기", "달빛 고양이", "바다"]);
    expect(await titles({ query: "고양이", sort: "ACCURACY" })).toEqual(["고양이", "고양이 키우기", "달빛 고양이", "바다"]);
  });

  it("가격순은 살 수 있는 가장 낮은 가격이 기준이고, 살 수 없는 도서는 항상 마지막이다", async () => {
    await addNew(await addBook("품절"), "SOLD_OUT", 1000);
    const a = await addBook("새 책 2만, 중고 5천");
    await addNew(a, "ON_SALE", 20000);
    await addMemberBook(a, { price: 5000 });
    await addNew(await addBook("새 책 1만"), "ON_SALE", 10000);
    expect(await titles({ sort: "PRICE_ASC" })).toEqual(["새 책 2만, 중고 5천", "새 책 1만", "품절"]);
    expect(await titles({ sort: "PRICE_DESC" })).toEqual(["새 책 1만", "새 책 2만, 중고 5천", "품절"]);
    // 조건이 있으면 조건에 맞는 상품의 가격이 기준이다.
    expect(await titles({ sort: "PRICE_ASC", types: "NEW" })).toEqual(["새 책 1만", "새 책 2만, 중고 5천", "품절"]);
  });

  it("판매량순은 30일이 지난 판매도 세고, 취소와 환불은 뺀다", async () => {
    await sell(await addNew(await addBook("2권")), 2);
    const old = await addBook("오래전 3권");
    await addNew(old);
    await sell(await addMemberBook(old, { status: "SOLD" }), 3, { paidAgo: "400 DAY" });
    const canceled = await addNew(await addBook("취소"));
    for (const options of [{ item: "CANCELED" }, { item: "REFUNDED" }, { order: "PENDING" }]) await sell(canceled, 9, options);
    expect(await titles({ sort: "SALES" })).toEqual(["오래전 3권", "2권", "취소"]);
  });

  it("평점순과 출간일순", async () => {
    await addNew(await addBook("평점 5", { rating_avg: 5, review_count: 1, published_date: "2020-01-01" }));
    await addNew(await addBook("평점 4", { rating_avg: 4, review_count: 9, published_date: null }));
    await addNew(await addBook("평점 4.5", { rating_avg: 4.5, review_count: 1, published_date: "2025-01-01" }));
    expect(await titles({ sort: "RATING" })).toEqual(["평점 5", "평점 4.5", "평점 4"]);
    expect(await titles({ sort: "PUBLISHED" })).toEqual(["평점 4.5", "평점 5", "평점 4"]);
  });
});
