import type { PoolConnection } from "mysql2/promise";
import { withTransaction } from "../../db.ts";
import { AppError } from "../../middlewares/error.ts";
import { notify } from "../notifications/notifications.service.ts";
import {
  closeReports,
  findHiddenProducts,
  findProductForAdmin,
  findReportedProducts,
  findReports,
  hasReported,
  hideProduct,
  insertReport,
  type LockedProduct,
  lockProduct,
  type ReportInput,
  unhideProduct,
} from "./product-reports.repository.ts";

const PAGE_SIZE = 20;
// 알림 내용은 300자까지 저장하므로 긴 제목은 줄인다.
const MAX_TITLE = 50;
const shorten = (title: string) => (title.length > MAX_TITLE ? `${title.slice(0, MAX_TITLE)}…` : title);

const productNotFound = () => new AppError(404, "PRODUCT_NOT_FOUND", "회원 중고 상품을 찾을 수 없습니다.");

async function requireProduct(conn: PoolConnection, id: number): Promise<LockedProduct> {
  const product = await lockProduct(conn, id);
  if (!product) throw productNotFound();
  return product;
}

// 판매 회원에게는 신고가 들어왔다는 것도 알리지 않는다 (FR-MK-12).
export async function reportProduct(userId: number, productId: number, input: ReportInput): Promise<void> {
  await withTransaction(async (conn) => {
    // 상품을 잠가서 같은 회원이 동시에 두 번 신고해도 하나씩 처리한다.
    const { status, sellerId } = await requireProduct(conn, productId);
    if (sellerId === userId) throw new AppError(409, "OWN_PRODUCT", "내가 판매하는 상품은 신고할 수 없습니다.");
    if (await hasReported(conn, productId, userId)) {
      throw new AppError(409, "ALREADY_REPORTED", "이미 신고한 상품입니다.");
    }
    if (status !== "ON_SALE") {
      throw new AppError(409, "NOT_ON_SALE", "판매 중인 상품만 신고할 수 있습니다.");
    }
    await insertReport(conn, productId, userId, input);
  });
}

export async function listReported(page: number) {
  return { ...(await findReportedProducts(page, PAGE_SIZE)), page, pageSize: PAGE_SIZE };
}

export async function listHidden(page: number) {
  return { ...(await findHiddenProducts(page, PAGE_SIZE)), page, pageSize: PAGE_SIZE };
}

export async function getProductForAdmin(id: number) {
  const [product, reports] = await Promise.all([findProductForAdmin(id), findReports(id)]);
  if (!product) throw productNotFound();
  return { ...product, reports };
}

// 신고가 없어도 숨길 수 있다. 처리할 신고가 있으면 함께 처리한다 (FR-MK-13).
export async function hide(adminId: number, productId: number, reason: string): Promise<void> {
  const { sellerId, title } = await withTransaction(async (conn) => {
    const product = await requireProduct(conn, productId);
    if (!(await hideProduct(conn, productId, reason))) {
      throw new AppError(
        409,
        "NOT_ON_SALE",
        "판매 중인 상품만 숨길 수 있습니다. 결제나 거래가 진행된 상품의 문제는 분쟁으로 처리합니다.",
      );
    }
    await closeReports(conn, productId, "HIDDEN", adminId);
    return product;
  });
  await notify([sellerId], {
    type: "TRADE",
    title: "판매 상품 숨김",
    content: `'${shorten(title)}' 상품을 숨겼습니다. 사유: ${reason}`,
    linkPath: "/my-shop",
  });
}

export async function dismiss(adminId: number, productId: number): Promise<void> {
  await withTransaction(async (conn) => {
    await requireProduct(conn, productId);
    if ((await closeReports(conn, productId, "DISMISSED", adminId)) === 0) {
      throw new AppError(409, "NO_WAITING_REPORT", "처리할 신고가 없습니다. 이미 처리한 신고인지 확인해 주세요.");
    }
  });
}

export async function unhide(productId: number): Promise<void> {
  if (!(await unhideProduct(productId))) {
    throw new AppError(409, "NOT_HIDDEN", "숨긴 상품이 아니거나 판매 회원이 삭제한 상품입니다.");
  }
}
