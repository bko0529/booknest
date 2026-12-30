import type { ResultSetHeader, RowDataPacket } from "mysql2";
import type { PoolConnection } from "mysql2/promise";
import { pool } from "../../db.ts";
import type { Grade } from "../member-products/member-products.repository.ts";

export type OfferStatus = "WAITING" | "ACCEPTED" | "REJECTED" | "EXPIRED" | "USED";
export type OfferedProduct = {
  status: "ON_SALE" | "HELD" | "SOLD" | "HIDDEN" | "DELETED";
  sellerId: number;
  title: string;
  price: number;
  acceptsOffers: boolean;
};
export type Offer = { id: number; productId: number; buyerId: number; bookId: number; title: string; price: number };
export type EndedOffer = Offer & { status: "WAITING" | "ACCEPTED"; productStatus: OfferedProduct["status"] };
export type ReceivedOffer = {
  id: number;
  productId: number;
  bookId: number;
  title: string;
  coverUrl: string | null;
  grade: Grade;
  listedPrice: number; // 지금 판매가
  price: number;
  status: OfferStatus;
  expiresAt: Date;
  createdAt: Date;
  buyerNickname: string;
};
export type MyOffer = { productId: number; price: number; status: OfferStatus; expiresAt: Date; count: number };

type Connection = Pick<PoolConnection, "execute">;

// 기한이 지났거나 더 이상 팔지 않는 상품의 제안
const ENDED = "(f.expires_at <= NOW() OR p.status NOT IN ('ON_SALE', 'HELD'))";
// 예약 작업이 아직 처리하지 않았어도 만료로 보여준다.
const STATUS = `IF(f.status IN ('WAITING', 'ACCEPTED') AND ${ENDED}, 'EXPIRED', f.status)`;
// 만료 처리할 제안. 제안 가격으로 결제하는 중이면 결제가 끝날 때까지 그대로 둔다.
const EXPIRABLE = `f.status IN ('WAITING', 'ACCEPTED') AND ${ENDED}
  AND NOT (f.status = 'ACCEPTED' AND p.status = 'HELD' AND p.held_by = f.buyer_id)`;
const OFFER = `f.id, f.product_id AS productId, f.buyer_id AS buyerId, p.book_id AS bookId, b.title, f.price`;
const TABLES = "price_offers f JOIN products p ON p.id = f.product_id JOIN books b ON b.id = p.book_id";

async function changed(conn: Connection, sql: string, values: (string | number)[]): Promise<boolean> {
  const [result] = await conn.execute<ResultSetHeader>(sql, values);
  return result.affectedRows === 1;
}

// 제안하고 답하는 동안 판매가와 상태가 바뀌지 않게 상품을 잠근다. 언제나 상품을 먼저, 제안을 나중에 잠근다.
export async function lockOfferedProduct(conn: PoolConnection, id: number): Promise<OfferedProduct | null> {
  const [rows] = await conn.execute<RowDataPacket[]>(
    `SELECT p.status, p.seller_id AS sellerId, b.title, p.price, p.accepts_offers AS acceptsOffers
       FROM products p JOIN books b ON b.id = p.book_id WHERE p.id = ? AND p.type = 'MEMBER' FOR UPDATE OF p`,
    [id],
  );
  const row = rows[0];
  return row ? ({ ...row, acceptsOffers: row.acceptsOffers === 1 } as OfferedProduct) : null;
}

// 상품을 잠근 뒤에 부른다. FOR SHARE로 방금 저장된 제안까지 센다.
export async function findOfferStatuses(conn: PoolConnection, productId: number, buyerId: number): Promise<OfferStatus[]> {
  const [rows] = await conn.execute<RowDataPacket[]>(
    "SELECT status FROM price_offers WHERE product_id = ? AND buyer_id = ? FOR SHARE",
    [productId, buyerId],
  );
  return rows.map((row) => row.status);
}

export async function insertOffer(
  conn: PoolConnection,
  offer: { productId: number; buyerId: number; price: number },
): Promise<number> {
  const [result] = await conn.execute<ResultSetHeader>(
    "INSERT INTO price_offers (product_id, buyer_id, price, expires_at) VALUES (?, ?, ?, NOW() + INTERVAL 48 HOUR)",
    [offer.productId, offer.buyerId, offer.price],
  );
  return result.insertId;
}

export async function findOffer(id: number): Promise<Offer | null> {
  const [rows] = await pool.execute<RowDataPacket[]>(`SELECT ${OFFER} FROM ${TABLES} WHERE f.id = ?`, [id]);
  return (rows[0] as Offer | undefined) ?? null;
}

const WAITING = "WHERE id = ? AND status = 'WAITING' AND expires_at > NOW()";

// 수락하면 구매 기한 24시간을 새로 정한다.
export const markAccepted = (conn: PoolConnection, id: number) =>
  changed(conn, `UPDATE price_offers SET status = 'ACCEPTED', expires_at = NOW() + INTERVAL 24 HOUR ${WAITING}`, [id]);

export const markRejected = (conn: PoolConnection, id: number) =>
  changed(conn, `UPDATE price_offers SET status = 'REJECTED' ${WAITING}`, [id]);

// 판매가가 바뀐 상품에서 답을 기다리던 제안을 만료한다. 이미 수락한 제안은 약속한 가격이므로 그대로 둔다.
export async function expireWaitingOffers(conn: PoolConnection, productId: number): Promise<Offer[]> {
  const [rows] = await conn.execute<RowDataPacket[]>(
    `SELECT ${OFFER} FROM ${TABLES} WHERE f.product_id = ? AND f.status = 'WAITING' FOR UPDATE OF f`,
    [productId],
  );
  await conn.execute("UPDATE price_offers SET status = 'EXPIRED' WHERE product_id = ? AND status = 'WAITING'", [productId]);
  return rows as Offer[];
}

// productId를 주면 그 상품의 제안만 찾는다.
export async function findEndedOffers(productId?: number): Promise<EndedOffer[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT ${OFFER}, f.status, p.status AS productStatus FROM ${TABLES}
      WHERE ${EXPIRABLE} ${productId === undefined ? "" : "AND f.product_id = ?"} ORDER BY f.id`,
    productId === undefined ? [] : [productId],
  );
  return rows as EndedOffer[];
}

// 찾은 뒤에 답하거나 구매했으면 바꾸지 않는다. 상품을 잠근 뒤에 부른다.
export const markExpired = (conn: PoolConnection, { id, status }: EndedOffer) =>
  changed(
    conn,
    `UPDATE price_offers f JOIN products p ON p.id = f.product_id SET f.status = 'EXPIRED'
      WHERE f.id = ? AND f.status = ? AND ${EXPIRABLE}`,
    [id, status],
  );

// 답을 기다리는 제안을 먼저, 그다음은 최근 제안부터 보여준다.
export async function findReceivedOffers(
  sellerId: number,
  page: number,
  pageSize: number,
): Promise<{ offers: ReceivedOffer[]; total: number }> {
  const [counts] = await pool.execute<RowDataPacket[]>(
    "SELECT COUNT(*) AS total FROM price_offers f JOIN products p ON p.id = f.product_id WHERE p.seller_id = ?",
    [sellerId],
  );
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT f.id, f.product_id AS productId, p.book_id AS bookId, b.title, b.cover_url AS coverUrl, p.grade,
            p.price AS listedPrice, f.price, ${STATUS} AS status, f.expires_at AS expiresAt, f.created_at AS createdAt,
            IF(u.status = 'WITHDRAWN', '탈퇴한 회원', u.nickname) AS buyerNickname
       FROM ${TABLES} JOIN users u ON u.id = f.buyer_id
      WHERE p.seller_id = ? ORDER BY ${STATUS} = 'WAITING' DESC, f.id DESC LIMIT ? OFFSET ?`,
    [sellerId, pageSize, (page - 1) * pageSize],
  );
  return { offers: rows as ReceivedOffer[], total: counts[0]!.total };
}

// 도서 상세에 보여줄 내 제안. 상품마다 마지막 제안과 지금까지 제안한 횟수
export async function findMyOffers(buyerId: number, bookId: number): Promise<MyOffer[]> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT productId, price, status, expiresAt, count FROM (
       SELECT f.product_id AS productId, f.price, ${STATUS} AS status, f.expires_at AS expiresAt,
              COUNT(*) OVER (PARTITION BY f.product_id) AS count,
              ROW_NUMBER() OVER (PARTITION BY f.product_id ORDER BY f.id DESC) AS nth
         FROM price_offers f JOIN products p ON p.id = f.product_id WHERE f.buyer_id = ? AND p.book_id = ?
     ) t WHERE nth = 1 ORDER BY productId`,
    [buyerId, bookId],
  );
  return rows as MyOffer[];
}

// 지금 살 수 있는 수락된 제안 가격. 주문할 때는 상품을 잠근 뒤에 conn을 넘긴다.
export async function findOfferPrices(
  buyerId: number,
  productIds: number[],
  conn?: PoolConnection,
): Promise<Map<number, number>> {
  if (productIds.length === 0) return new Map();
  const [rows] = await (conn ?? pool).query<RowDataPacket[]>(
    `SELECT product_id AS productId, price FROM price_offers
      WHERE buyer_id = ? AND product_id IN (?) AND status = 'ACCEPTED' AND expires_at > NOW() ${conn ? "FOR SHARE" : ""}`,
    [buyerId, productIds],
  );
  return new Map(rows.map((row) => [row.productId, row.price]));
}

// 결제를 마친 주문에 쓴 제안. 주문을 만들 때 기한이 남아 있던 제안만 쓴 것이다.
export async function markOffersUsed(conn: PoolConnection, orderId: number): Promise<void> {
  await conn.execute(
    `UPDATE price_offers f JOIN order_items oi ON oi.product_id = f.product_id JOIN orders o ON o.id = oi.order_id
        SET f.status = 'USED'
      WHERE o.id = ? AND f.buyer_id = o.user_id AND f.status = 'ACCEPTED' AND f.expires_at > o.created_at`,
    [orderId],
  );
}
