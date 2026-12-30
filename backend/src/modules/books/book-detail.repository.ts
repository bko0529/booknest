import type { RowDataPacket } from "mysql2";
import { pool } from "../../db.ts";
import { sellerRating } from "../sellers/sellers.repository.ts";
import type { GRADES } from "./search-books.repository.ts";

type Grade = (typeof GRADES)[number];

export type BookDetail = {
  id: number;
  isbn: string;
  title: string;
  author: string;
  publisher: string;
  publishedDate: string | null;
  listPrice: number;
  coverUrl: string | null;
  description: string | null;
  toc: string | null;
  ratingAvg: number;
  reviewCount: number;
};
export type NewProduct = { id: number; price: number; status: "ON_SALE" | "SOLD_OUT" };
export type BuybackProduct = { id: number; grade: Grade; price: number };
export type MemberProduct = BuybackProduct & {
  shippingFee: number;
  description: string | null;
  ownerNote: string | null; // 전 주인의 한 줄
  imageUrls: string[] | null;
  sellerId: number;
  sellerNickname: string;
  // 아직 평점을 받지 않은 판매자는 null
  sellerRating: number | null;
  questionCount: number;
  acceptsOffers: boolean; // 가격 제안을 받을지
};

export async function findBookDetail(bookId: number): Promise<BookDetail | null> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT id, isbn, title, author, publisher, DATE_FORMAT(published_date, '%Y-%m-%d') AS publishedDate,
            list_price AS listPrice, cover_url AS coverUrl, description, toc,
            CAST(rating_avg AS DOUBLE) AS ratingAvg, review_count AS reviewCount
       FROM books WHERE id = ?`,
    [bookId],
  );
  return (rows[0] as BookDetail | undefined) ?? null;
}

// 판매 중지하거나 삭제한 새 책은 없는 것으로 본다. 재고 수량은 알려주지 않고 품절인지만 알려준다.
export async function findNewProduct(bookId: number): Promise<NewProduct | null> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    "SELECT id, price, status FROM products WHERE book_id = ? AND type = 'NEW' AND status IN ('ON_SALE', 'SOLD_OUT')",
    [bookId],
  );
  return (rows[0] as NewProduct | undefined) ?? null;
}

export async function findBuybackProducts(bookId: number): Promise<BuybackProduct[]> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT id, grade, price FROM products
      WHERE book_id = ? AND type = 'BUYBACK' AND status = 'ON_SALE' ORDER BY price, id`,
    [bookId],
  );
  return rows as BuybackProduct[];
}

// 판매자의 이름과 연락처는 꺼내지 않는다.
export async function findMemberProducts(bookId: number): Promise<MemberProduct[]> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT p.id, p.grade, p.price, p.shipping_fee AS shippingFee, p.description, p.owner_note AS ownerNote,
            p.image_urls AS imageUrls, p.seller_id AS sellerId, u.nickname AS sellerNickname,
            ${sellerRating("p.seller_id")} AS sellerRating,
            (SELECT COUNT(*) FROM product_questions WHERE product_id = p.id) AS questionCount,
            p.accepts_offers AS acceptsOffers
       FROM products p JOIN users u ON u.id = p.seller_id
      WHERE p.book_id = ? AND p.type = 'MEMBER' AND p.status = 'ON_SALE' ORDER BY p.price, p.id`,
    [bookId],
  );
  return rows.map((row) => ({ ...row, acceptsOffers: row.acceptsOffers === 1 }) as MemberProduct);
}
