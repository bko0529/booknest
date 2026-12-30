import type { RowDataPacket } from "mysql2";
import { pool } from "../../db.ts";
import type { GRADES } from "../books/search-books.repository.ts";

// 판매자가 받은 평점의 평균. 남긴 평점이 없으면 null이다. 저장된 평점으로 매번 계산하므로 새 평점이 바로 반영된다.
export const sellerRating = (sellerId: "p.seller_id" | "u.id") =>
  `(SELECT CAST(AVG(i.seller_rating) AS DOUBLE)
      FROM products s JOIN order_items i ON i.product_id = s.id WHERE s.seller_id = ${sellerId})`;

// 아직 평점을 받지 않은 판매자의 rating과 묶음 할인을 정하지 않은 판매자의 bundleDiscount는 null
export type Seller = { id: number; nickname: string; rating: number | null; bundleDiscount: number | null };
export type SellerProduct = {
  id: number;
  bookId: number;
  title: string;
  coverUrl: string | null;
  grade: (typeof GRADES)[number];
  price: number;
  shippingFee: number;
};

// 판매 등록을 한 적이 있는 회원만 찾는다. 이름과 연락처는 꺼내지 않는다.
export async function findSeller(id: number): Promise<Seller | null> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT u.id, u.nickname, ${sellerRating("u.id")} AS rating, u.bundle_discount AS bundleDiscount FROM users u
      WHERE u.id = ? AND u.status <> 'WITHDRAWN' AND EXISTS (SELECT 1 FROM products p WHERE p.seller_id = u.id)`,
    [id],
  );
  return (rows[0] as Seller | undefined) ?? null;
}

export async function findSellerProducts(
  sellerId: number,
  page: number,
  pageSize: number,
): Promise<{ products: SellerProduct[]; total: number }> {
  const where = "p.seller_id = ? AND p.type = 'MEMBER' AND p.status = 'ON_SALE'";
  const [counts] = await pool.execute<RowDataPacket[]>(`SELECT COUNT(*) AS total FROM products p WHERE ${where}`, [sellerId]);
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT p.id, p.book_id AS bookId, b.title, b.cover_url AS coverUrl, p.grade, p.price, p.shipping_fee AS shippingFee
       FROM products p JOIN books b ON b.id = p.book_id
      WHERE ${where} ORDER BY p.created_at DESC, p.id DESC LIMIT ? OFFSET ?`,
    [sellerId, pageSize, (page - 1) * pageSize],
  );
  return { products: rows as SellerProduct[], total: counts[0]!.total };
}
