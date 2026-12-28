import type { ResultSetHeader, RowDataPacket } from "mysql2";
import type { PoolConnection } from "mysql2/promise";
import { pool } from "../../db.ts";
import type { Grade } from "../member-products/member-products.repository.ts";

export const REPORT_REASONS = ["NOT_BOOK", "FALSE_INFO", "INAPPROPRIATE", "ETC"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
export type ReportInput = { reason: ReportReason; detail: string };
// 회원 중고의 상태. 품절과 판매 중지는 새 책에만 있다.
type ProductStatus = "ON_SALE" | "HELD" | "SOLD" | "HIDDEN" | "DELETED";

export type LockedProduct = { status: ProductStatus; sellerId: number; title: string };
export type ProductSummary = {
  id: number;
  bookId: number;
  title: string;
  coverUrl: string | null;
  grade: Grade;
  price: number;
  status: ProductStatus;
  sellerId: number;
  sellerNickname: string;
};
export type ReportedProduct = ProductSummary & { reportCount: number; firstReportedAt: Date };
export type HiddenProduct = ProductSummary & { hiddenReason: string };
export type ProductForAdmin = ProductSummary & {
  shippingFee: number;
  description: string | null;
  ownerNote: string | null;
  imageUrls: string[];
  hiddenReason: string | null;
  createdAt: Date;
};
export type Report = ReportInput & {
  id: number;
  reporterNickname: string;
  status: "WAITING" | "HIDDEN" | "DISMISSED";
  createdAt: Date;
  handledAt: Date | null;
};

const nickname = (user: string) => `IF(${user}.status = 'WITHDRAWN', '탈퇴한 회원', ${user}.nickname)`;
const SUMMARY = `p.id, p.book_id AS bookId, b.title, b.cover_url AS coverUrl, p.grade, p.price, p.status,
  p.seller_id AS sellerId, ${nickname("s")} AS sellerNickname`;
const TABLES = "products p JOIN books b ON b.id = p.book_id JOIN users s ON s.id = p.seller_id";

// 신고하거나 숨기는 동안 상품의 상태가 바뀌지 않게 잠근다. 회원 중고가 아니면 없는 것으로 본다.
export async function lockProduct(conn: PoolConnection, id: number): Promise<LockedProduct | null> {
  const [rows] = await conn.execute<RowDataPacket[]>(
    `SELECT p.status, p.seller_id AS sellerId, b.title FROM products p JOIN books b ON b.id = p.book_id
      WHERE p.id = ? AND p.type = 'MEMBER' FOR UPDATE OF p`,
    [id],
  );
  return (rows[0] as LockedProduct | undefined) ?? null;
}

export async function hasReported(conn: PoolConnection, productId: number, userId: number): Promise<boolean> {
  const [rows] = await conn.execute<RowDataPacket[]>(
    "SELECT id FROM product_reports WHERE product_id = ? AND reporter_id = ?",
    [productId, userId],
  );
  return rows.length > 0;
}

export async function insertReport(
  conn: PoolConnection,
  productId: number,
  userId: number,
  { reason, detail }: ReportInput,
): Promise<void> {
  await conn.execute("INSERT INTO product_reports (product_id, reporter_id, reason, detail) VALUES (?, ?, ?, ?)", [
    productId,
    userId,
    reason,
    detail,
  ]);
}

// 처리할 신고가 있는 상품. 많이 신고된 상품부터, 같으면 먼저 신고된 상품부터 보여준다.
// 판매 회원이 삭제한 상품은 숨길 것이 없어 뺀다.
export async function findReportedProducts(
  page: number,
  pageSize: number,
): Promise<{ products: ReportedProduct[]; total: number }> {
  const [counts] = await pool.execute<RowDataPacket[]>(
    `SELECT COUNT(DISTINCT r.product_id) AS total FROM product_reports r JOIN products p ON p.id = r.product_id
      WHERE r.status = 'WAITING' AND p.status <> 'DELETED'`,
  );
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT ${SUMMARY}, w.reportCount, w.firstReportedAt
       FROM ${TABLES}
       JOIN (SELECT product_id, COUNT(*) AS reportCount, MIN(created_at) AS firstReportedAt
               FROM product_reports WHERE status = 'WAITING' GROUP BY product_id) w ON w.product_id = p.id
      WHERE p.status <> 'DELETED' ORDER BY w.reportCount DESC, w.firstReportedAt, p.id LIMIT ? OFFSET ?`,
    [pageSize, (page - 1) * pageSize],
  );
  return { products: rows as ReportedProduct[], total: counts[0]!.total };
}

export async function findHiddenProducts(
  page: number,
  pageSize: number,
): Promise<{ products: HiddenProduct[]; total: number }> {
  const [counts] = await pool.execute<RowDataPacket[]>("SELECT COUNT(*) AS total FROM products WHERE status = 'HIDDEN'");
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT ${SUMMARY}, p.hidden_reason AS hiddenReason FROM ${TABLES}
      WHERE p.status = 'HIDDEN' ORDER BY p.id DESC LIMIT ? OFFSET ?`,
    [pageSize, (page - 1) * pageSize],
  );
  return { products: rows as HiddenProduct[], total: counts[0]!.total };
}

export async function findProductForAdmin(id: number): Promise<ProductForAdmin | null> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT ${SUMMARY}, p.shipping_fee AS shippingFee, p.description, p.owner_note AS ownerNote,
            IFNULL(p.image_urls, JSON_ARRAY()) AS imageUrls,
            p.hidden_reason AS hiddenReason, p.created_at AS createdAt
       FROM ${TABLES} WHERE p.id = ? AND p.type = 'MEMBER'`,
    [id],
  );
  return (rows[0] as ProductForAdmin | undefined) ?? null;
}

// 처리할 신고를 먼저, 그다음 최근 신고부터 돌려준다.
export async function findReports(productId: number): Promise<Report[]> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT r.id, r.reason, r.detail, r.status, r.created_at AS createdAt, r.handled_at AS handledAt,
            ${nickname("u")} AS reporterNickname
       FROM product_reports r JOIN users u ON u.id = r.reporter_id
      WHERE r.product_id = ? ORDER BY r.status = 'WAITING' DESC, r.id DESC`,
    [productId],
  );
  return rows as Report[];
}

export async function hideProduct(conn: PoolConnection, id: number, reason: string): Promise<boolean> {
  const [result] = await conn.execute<ResultSetHeader>(
    "UPDATE products SET status = 'HIDDEN', hidden_reason = ? WHERE id = ? AND type = 'MEMBER' AND status = 'ON_SALE'",
    [reason, id],
  );
  return result.affectedRows === 1;
}

export async function unhideProduct(id: number): Promise<boolean> {
  const [result] = await pool.execute<ResultSetHeader>(
    "UPDATE products SET status = 'ON_SALE', hidden_reason = NULL WHERE id = ? AND status = 'HIDDEN'",
    [id],
  );
  return result.affectedRows === 1;
}

// 이 상품의 처리할 신고를 한 번에 처리한다. 처리한 신고 수를 돌려준다.
export async function closeReports(
  conn: PoolConnection,
  productId: number,
  status: "HIDDEN" | "DISMISSED",
  adminId: number,
): Promise<number> {
  const [result] = await conn.execute<ResultSetHeader>(
    `UPDATE product_reports SET status = ?, handled_by = ?, handled_at = NOW()
      WHERE product_id = ? AND status = 'WAITING'`,
    [status, adminId, productId],
  );
  return result.affectedRows;
}
