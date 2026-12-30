import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.ts";
import { pool } from "../src/db.ts";
import { addBook, addBuybackBook, addMemberBook, addNew, resetDb, sell } from "./book-fixtures.ts";

const detail = (id: number | string) => request(app).get(`/api/books/${id}`);
const ids = (products: { id: number }[]) => products.map((product) => product.id);

beforeEach(resetDb);
afterAll(() => pool.end());

describe("도서 상세 (FR-SC-05)", () => {
  it("도서 정보를 모두 돌려준다", async () => {
    const id = await addBook("달빛 서점", {
      isbn: "9788900000015", published_date: "2024-03-15", cover_url: "/covers/sample.svg", description: "소개",
      toc: "1장", rating_avg: 4.25, review_count: 4,
    });
    const res = await detail(id);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      id, isbn: "9788900000015", title: "달빛 서점", author: "저자", publisher: "출판사", publishedDate: "2024-03-15",
      listPrice: 20000, coverUrl: "/covers/sample.svg", description: "소개", toc: "1장", ratingAvg: 4.25,
      reviewCount: 4, newProduct: null, buybackProducts: [], memberProducts: [],
    });
  });

  it("없는 도서는 404, 잘못된 번호는 400을 돌려준다", async () => {
    expect((await detail(999999)).body.code).toBe("BOOK_NOT_FOUND");
    for (const bad of ["abc", "0", "-1", "1.5"]) expect((await detail(bad)).status, bad).toBe(400);
  });
});

describe("판매 목록 (FR-SC-06)", () => {
  it("새 책은 가격과 품절 여부만 알려주고, 판매 중지와 삭제는 숨긴다", async () => {
    const onSale = await addBook("판매중");
    const productId = await addNew(onSale);
    expect((await detail(onSale)).body.newProduct).toEqual({ id: productId, price: 18000, status: "ON_SALE" });
    const soldOut = await addBook("품절");
    await addNew(soldOut, "SOLD_OUT");
    expect((await detail(soldOut)).body.newProduct.status).toBe("SOLD_OUT");
    for (const status of ["STOPPED", "DELETED"]) {
      const id = await addBook(status);
      await addNew(id, status);
      expect((await detail(id)).body.newProduct).toBeNull();
    }
  });

  it("중고는 유형별로 나눠 낮은 가격순으로 보여주고, 살 수 없는 상품과 다른 도서의 상품은 뺀다", async () => {
    const id = await addBook("책");
    const other = await addBook("다른 책");
    await addMemberBook(other);
    await addBuybackBook(other);
    const buyback = [await addBuybackBook(id, { price: 9000 }), await addBuybackBook(id, { price: 8000, grade: "FAIR" })];
    const member = [await addMemberBook(id, { price: 7000 }), await addMemberBook(id, { price: 5000 })];
    for (const status of ["SOLD", "HELD", "DELETED"]) {
      await addMemberBook(id, { status });
      await addBuybackBook(id, { status });
    }
    await addMemberBook(id, { status: "HIDDEN", hidden_reason: "신고" });
    const { body } = await detail(id);
    expect(ids(body.buybackProducts)).toEqual([buyback[1], buyback[0]]);
    expect(body.buybackProducts[0]).toEqual({ id: buyback[1], grade: "FAIR", price: 8000 });
    expect(ids(body.memberProducts)).toEqual([member[1], member[0]]);
  });

  it("회원 중고는 닉네임, 평점, 상태 설명, 사진, 배송비를 보여주고 다른 개인정보는 보내지 않는다", async () => {
    const id = await addBook("책");
    const productId = await addMemberBook(id, {
      image_urls: JSON.stringify(["/a.jpg", "/b.jpg"]), description: "모서리가 조금 접혔어요.",
    });
    const expected = {
      id: productId, grade: "GOOD", price: 9000, shippingFee: 3000, imageUrls: ["/a.jpg", "/b.jpg"],
      description: "모서리가 조금 접혔어요.", sellerId: expect.any(Number), sellerNickname: "독서왕", sellerRating: null,
      ownerNote: null, questionCount: 0, acceptsOffers: false,
    };
    expect((await detail(id)).body.memberProducts).toEqual([expected]);
    // 평점은 판매자가 판 다른 책까지 합해 평균을 낸다. 평점을 남기지 않은 주문은 세지 않는다.
    for (const rating of [5, 4, null]) {
      const sold = await addMemberBook(await addBook("팔린 책"), { status: "SOLD" });
      await sell(sold, 1, { item: "CONFIRMED" });
      await pool.query("UPDATE order_items SET seller_rating = ? WHERE product_id = ?", [rating, sold]);
    }
    expect((await detail(id)).body.memberProducts).toEqual([{ ...expected, sellerRating: 4.5 }]);
  });
});
