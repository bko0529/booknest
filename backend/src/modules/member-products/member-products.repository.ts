import type { ResultSetHeader, RowDataPacket } from "mysql2";
import type { PoolConnection } from "mysql2/promise";
import { pool } from "../../db.ts";
import { VISIBLE_NEW } from "../books/book-card.ts";
import type { GRADES } from "../books/search-books.repository.ts";

export type Grade = (typeof GRADES)[number];
export type ProductInput = {
  grade: Grade;
  description: string;
  ownerNote: string | null; // 전 주인의 한 줄
  price: number;
  shippingFee: number;
  acceptsOffers: boolean; // 가격 제안을 받을지
};
export type SellerStatus = { hasAccount: boolean; restrictedUntil: Date | null };
type ProductStatus = "ON_SALE" | "HELD" | "SOLD" | "HIDDEN" | "DELETED";
export type MyProduct = ProductInput & {
  id: number;
  bookId: number;
  title: string;
  coverUrl: string | null;
  listPrice: number;
  imageUrls: string[];
  hiddenReason: string | null;
  createdAt: Date;
};
export type TradeState = {
  status: ProductStatus;
  // 팔린 상품의 마지막 주문. 팔리지 않았으면 둘 다 null
  itemStatus: "ORDERED" | "CANCELED" | "RETURN_REQUESTED" | "DISPUTED" | "CONFIRMED" | "REFUNDED" | null;
  deliveryStatus: "READY" | "PREPARING" | "SHIPPED" | "SHIPPING" | "DELIVERED" | "CANCELED" | null;
};
export type ListedProduct = MyProduct & TradeState & { questionCount: number; waitingQuestionCount: number; waitingOfferCount: number };

type Connection = Pick<PoolConnection, "execute">;

const SELLER_STATUS = `SELECT account_number IS NOT NULL AS hasAccount,
  IF(sell_restricted_until > NOW(), sell_restricted_until, NULL) AS restrictedUntil FROM users WHERE id = ?`;
const toSellerStatus = (row: RowDataPacket): SellerStatus => ({
  hasAccount: row.hasAccount === 1,
  restrictedUntil: row.restrictedUntil,
});

export async function findSellerStatus(userId: number): Promise<SellerStatus> {
  const [rows] = await pool.execute<RowDataPacket[]>(SELLER_STATUS, [userId]);
  return toSellerStatus(rows[0]!);
}

// 등록하는 동안 회원의 계좌와 판매 제한이 바뀌지 않게 잠근다.
export async function lockSeller(conn: PoolConnection, userId: number): Promise<SellerStatus> {
  const [rows] = await conn.execute<RowDataPacket[]>(`${SELLER_STATUS} FOR UPDATE`, [userId]);
  return toSellerStatus(rows[0]!);
}

const MY_PRODUCT = `SELECT p.id, p.book_id AS bookId, b.title, b.cover_url AS coverUrl, b.list_price AS listPrice,
  p.grade, p.description, p.owner_note AS ownerNote, p.price, p.shipping_fee AS shippingFee,
  p.accepts_offers AS acceptsOffers, IFNULL(p.image_urls, JSON_ARRAY()) AS imageUrls,
  p.hidden_reason AS hiddenReason, p.created_at AS createdAt, p.status`;
const toProduct = <T>(row: RowDataPacket) => ({ ...row, acceptsOffers: row.acceptsOffers === 1 }) as T;

// 삭제한 상품은 보여주지 않는다.
export async function findMyProducts(
  userId: number,
  page: number,
  pageSize: number,
): Promise<{ products: ListedProduct[]; total: number }> {
  const [counts] = await pool.execute<RowDataPacket[]>(
    "SELECT COUNT(*) AS total FROM products WHERE seller_id = ? AND status <> 'DELETED'",
    [userId],
  );
  const [rows] = await pool.query<RowDataPacket[]>(
    `${MY_PRODUCT}, t.itemStatus, t.deliveryStatus,
            (SELECT COUNT(*) FROM product_questions WHERE product_id = p.id) AS questionCount,
            (SELECT COUNT(*) FROM product_questions WHERE product_id = p.id AND answer IS NULL) AS waitingQuestionCount,
            (SELECT COUNT(*) FROM price_offers
              WHERE product_id = p.id AND status = 'WAITING' AND expires_at > NOW()) AS waitingOfferCount
       FROM products p JOIN books b ON b.id = p.book_id
       LEFT JOIN LATERAL (
         SELECT oi.status AS itemStatus, d.status AS deliveryStatus
           FROM order_items oi JOIN deliveries d ON d.id = oi.delivery_id JOIN orders o ON o.id = oi.order_id
          WHERE oi.product_id = p.id AND o.status = 'PAID' ORDER BY oi.id DESC LIMIT 1
       ) t ON p.status = 'SOLD'
      WHERE p.seller_id = ? AND p.status <> 'DELETED' ORDER BY p.id DESC LIMIT ? OFFSET ?`,
    [userId, pageSize, (page - 1) * pageSize],
  );
  return { products: rows.map((row) => toProduct<ListedProduct>(row)), total: counts[0]!.total };
}

const MINE = "FROM products p JOIN books b ON b.id = p.book_id WHERE p.id = ? AND p.seller_id = ? AND p.status <> 'DELETED'";

export async function findMyProduct(
  userId: number,
  id: number,
  conn: Connection = pool,
): Promise<(MyProduct & { status: ProductStatus }) | null> {
  const [rows] = await conn.execute<RowDataPacket[]>(`${MY_PRODUCT} ${MINE}`, [id, userId]);
  return rows[0] ? toProduct(rows[0]) : null;
}

// 수정하거나 삭제하는 동안 다른 회원이 결제를 시작하지 못하게 잠근다.
export async function lockMyProduct(
  conn: PoolConnection,
  userId: number,
  id: number,
): Promise<(MyProduct & { status: ProductStatus }) | null> {
  const [rows] = await conn.execute<RowDataPacket[]>(`${MY_PRODUCT} ${MINE} FOR UPDATE OF p`, [id, userId]);
  return rows[0] ? toProduct(rows[0]) : null;
}

export async function insertMemberProduct(
  conn: PoolConnection,
  product: ProductInput & { bookId: number; sellerId: number; imageUrls: string[] },
): Promise<number> {
  const [result] = await conn.execute<ResultSetHeader>(
    `INSERT INTO products (book_id, type, seller_id, grade, description, owner_note, price, shipping_fee,
                           accepts_offers, image_urls)
     VALUES (?, 'MEMBER', ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      product.bookId,
      product.sellerId,
      product.grade,
      product.description,
      product.ownerNote,
      product.price,
      product.shippingFee,
      product.acceptsOffers,
      JSON.stringify(product.imageUrls),
    ],
  );
  return result.insertId;
}

export async function updateMemberProduct(
  conn: PoolConnection,
  id: number,
  product: ProductInput & { imageUrls: string[] },
): Promise<boolean> {
  const [result] = await conn.execute<ResultSetHeader>(
    `UPDATE products SET grade = ?, description = ?, owner_note = ?, price = ?, shipping_fee = ?,
                         accepts_offers = ?, image_urls = ?
      WHERE id = ? AND status = 'ON_SALE'`,
    [
      product.grade,
      product.description,
      product.ownerNote,
      product.price,
      product.shippingFee,
      product.acceptsOffers,
      JSON.stringify(product.imageUrls),
      id,
    ],
  );
  return result.affectedRows === 1;
}

// 장바구니에 담긴 상품이 판매 완료로 보이도록 줄은 남기고 상태만 바꾼다.
export async function markProductDeleted(conn: PoolConnection, id: number): Promise<boolean> {
  const [result] = await conn.execute<ResultSetHeader>(
    "UPDATE products SET status = 'DELETED', image_urls = NULL WHERE id = ? AND status IN ('ON_SALE', 'HIDDEN')",
    [id],
  );
  return result.affectedRows === 1;
}

// 관리자가 숨긴 상품의 사진. 삭제할 때까지 바뀌지 않게 잠근다.
export async function lockHiddenProducts(conn: PoolConnection, sellerId: number): Promise<{ id: number; imageUrls: string[] }[]> {
  const [rows] = await conn.execute<RowDataPacket[]>(
    `SELECT id, IFNULL(image_urls, JSON_ARRAY()) AS imageUrls FROM products
      WHERE seller_id = ? AND status = 'HIDDEN' ORDER BY id FOR UPDATE`,
    [sellerId],
  );
  return rows as { id: number; imageUrls: string[] }[];
}

export type TradeRow = { grade: Grade; price: number; completedAt: Date; averagePrice: number; count: number };

// 최근 6개월 동안 거래 완료된 회원 중고. 실제 판매 금액은 주문 당시 가격에서 묶음 할인을 뺀 금액이다.
// 등급마다 평균과 최근 거래 몇 건만 돌려준다. 회원 정보는 꺼내지 않는다.
export async function findRecentTrades(isbn: string, limit: number): Promise<TradeRow[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT grade, price, completedAt, averagePrice, count FROM (
       SELECT p.grade, oi.unit_price - oi.discount_amount AS price, oi.confirmed_at AS completedAt,
              CAST(ROUND(AVG(oi.unit_price - oi.discount_amount) OVER (PARTITION BY p.grade)) AS SIGNED) AS averagePrice,
              COUNT(*) OVER (PARTITION BY p.grade) AS count,
              ROW_NUMBER() OVER (PARTITION BY p.grade ORDER BY oi.confirmed_at DESC, oi.id DESC) AS nth
         FROM books b JOIN products p ON p.book_id = b.id JOIN order_items oi ON oi.product_id = p.id
        WHERE b.isbn = ? AND p.type = 'MEMBER' AND oi.status = 'CONFIRMED'
          AND oi.confirmed_at >= NOW() - INTERVAL 6 MONTH
     ) t WHERE nth <= ? ORDER BY grade, nth`,
    [isbn, limit],
  );
  return rows as TradeRow[];
}

export async function findNewPrice(isbn: string): Promise<number | null> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT n.price FROM books b JOIN products n ON ${VISIBLE_NEW} WHERE b.isbn = ?`,
    [isbn],
  );
  return rows[0]?.price ?? null;
}
