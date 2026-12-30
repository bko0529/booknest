import type { PoolConnection } from "mysql2/promise";
import { rejectContact } from "../../contact-check.ts";
import { withTransaction } from "../../db.ts";
import { formatDate } from "../../format-date.ts";
import { AppError } from "../../middlewares/error.ts";
import { tooManyImages } from "../../middlewares/images.ts";
import { removeImages, saveImages } from "../../uploads.ts";
import { getBookByIsbn } from "../books/book-lookup.service.ts";
import { insertBookIfMissing } from "../books/books.repository.ts";
import { GRADES } from "../books/search-books.repository.ts";
import { deleteDraft } from "../listing-drafts/listing-drafts.repository.ts";
import { expireWaitingOffers } from "../price-offers/price-offers.repository.ts";
import { notifyPriceChanged } from "../price-offers/price-offers.service.ts";
import { findWishers } from "../wishlists/wishlists.repository.ts";
import { notifyListed, notifyPriceDrop } from "../wishlists/wishlists.service.ts";
import {
  findMyProduct,
  findMyProducts,
  findNewPrice,
  findRecentTrades,
  findSellerStatus,
  insertMemberProduct,
  lockHiddenProducts,
  lockMyProduct,
  lockSeller,
  markProductDeleted,
  type ProductInput,
  type SellerStatus,
  type TradeState,
  updateMemberProduct,
} from "./member-products.repository.ts";

const PAGE_SIZE = 20;
const MAX_TRADES = 5;
export const MAX_PRODUCT_IMAGES = 5;
export const PRODUCT_IMAGES = "products";
const IMAGE_PATH = "/api/product-images/";
const toUrl = (name: string) => IMAGE_PATH + name;
const toName = (url: string) => url.slice(IMAGE_PATH.length);

const won = (value: number) => `${value.toLocaleString("ko-KR")}원`;
const productNotFound = () => new AppError(404, "PRODUCT_NOT_FOUND", "상품을 찾을 수 없습니다.");
const inTrade = () =>
  new AppError(409, "PRODUCT_IN_TRADE", "결제나 거래가 진행된 상품은 수정하거나 삭제할 수 없습니다.");

export const sellerStatus = (userId: number): Promise<SellerStatus> => findSellerStatus(userId);

// 정산 계좌가 없거나 판매 제한 중이면 새로 등록할 수 없다 (FR-MK-01, FR-MK-06).
function checkCanSell({ hasAccount, restrictedUntil }: SellerStatus): void {
  if (!hasAccount) {
    throw new AppError(409, "SETTLEMENT_ACCOUNT_REQUIRED", "판매 대금을 받을 정산 계좌를 먼저 등록해 주세요.");
  }
  if (restrictedUntil) {
    throw new AppError(403, "SELLING_RESTRICTED", `판매 제한 중입니다. ${formatDate(restrictedUntil)}까지 새로 판매 등록할 수 없습니다.`);
  }
}

function checkPrice(price: number, listPrice: number): void {
  if (price > listPrice) {
    throw new AppError(400, "PRICE_OUT_OF_RANGE", `판매가는 정가(${won(listPrice)})보다 높을 수 없습니다.`);
  }
}

function checkImageCount(count: number): void {
  if (count === 0) throw new AppError(400, "IMAGE_REQUIRED", "상품 사진을 1장 이상 올려 주세요.");
  if (count > MAX_PRODUCT_IMAGES) throw tooManyImages(MAX_PRODUCT_IMAGES);
}

// 처음 보는 도서이면 도서 정보도 함께 저장하고, 관심 도서로 등록한 회원에게 알린다 (FR-SC-08, FR-SC-11).
export async function registerProduct(
  sellerId: number,
  { isbn, ...input }: ProductInput & { isbn: string },
  images: Buffer[],
): Promise<{ id: number; bookId: number }> {
  checkImageCount(images.length);
  rejectContact(input.ownerNote, "한 줄에");
  checkCanSell(await findSellerStatus(sellerId));
  const info = await getBookByIsbn(isbn);
  checkPrice(input.price, info.listPrice);

  const names = await saveImages(PRODUCT_IMAGES, images);
  const saved = await withTransaction(async (conn) => {
    checkCanSell(await lockSeller(conn, sellerId));
    const book = await insertBookIfMissing(conn, info);
    checkPrice(input.price, book.listPrice);
    const id = await insertMemberProduct(conn, { ...input, sellerId, bookId: book.id, imageUrls: names.map(toUrl) });
    // 판매 준비 목록에 담아 둔 도서이면 뺀다 (FR-MK-22).
    await deleteDraft(conn, sellerId, book.id);
    return { id, book, wishers: await findWishers(conn, book.id) };
  }).catch(async (error) => {
    await removeImages(PRODUCT_IMAGES, names);
    throw error;
  });

  const { id, book } = saved;
  const { grade, price } = input;
  await notifyListed(
    saved.wishers.filter(({ userId }) => userId !== sellerId),
    { type: "MEMBER", bookId: book.id, title: book.title, grade, price },
  );
  return { id, bookId: book.id };
}

export type TradeStatus =
  | "ON_SALE"
  | "HIDDEN"
  | "HELD"
  | "READY"
  | "SHIPPING"
  | "DELIVERED"
  | "CONFIRMED"
  | "DISPUTED"
  | "CANCELED";

// 상품과 주문의 상태를 판매 회원에게 보여줄 상태 하나로 바꾼다 (FR-MK-02).
export function tradeStatus({ status, itemStatus, deliveryStatus }: TradeState): TradeStatus {
  if (status === "ON_SALE" || status === "HIDDEN" || status === "HELD") return status;
  switch (itemStatus) {
    case "CONFIRMED":
    case "DISPUTED":
      return itemStatus;
    case "CANCELED":
    case "REFUNDED":
      return "CANCELED";
  }
  if (deliveryStatus === "DELIVERED") return "DELIVERED";
  return deliveryStatus === "SHIPPED" || deliveryStatus === "SHIPPING" ? "SHIPPING" : "READY";
}

export async function listMine(userId: number, page: number) {
  const { products, total } = await findMyProducts(userId, page, PAGE_SIZE);
  return {
    products: products.map(({ itemStatus, deliveryStatus, ...product }) => ({
      ...product,
      status: tradeStatus({ status: product.status, itemStatus, deliveryStatus }),
    })),
    total,
    page,
    pageSize: PAGE_SIZE,
  };
}

// 수정 화면에 채울 내용. 판매 중인 상품만 돌려준다.
export async function findMine(userId: number, id: number) {
  const product = await findMyProduct(userId, id);
  if (!product) throw productNotFound();
  checkEditable(product.status);
  return product;
}

function checkEditable(status: TradeState["status"]): void {
  if (status === "HIDDEN") {
    throw new AppError(409, "PRODUCT_HIDDEN", "관리자가 숨긴 상품은 수정할 수 없습니다. 삭제만 할 수 있습니다.");
  }
  if (status !== "ON_SALE") throw inTrade();
}

// 남길 사진과 새 사진을 합쳐 1~5장을 둔다. 쓰지 않게 된 사진은 저장이 끝난 뒤에 지운다.
// 가격을 내렸으면 희망 가격이 된 회원에게 알린다 (FR-SC-11).
// 가격이 바뀌면 답을 기다리던 가격 제안은 만료한다 (FR-MK-17).
export async function editProduct(
  userId: number,
  id: number,
  { keepImageUrls, ...input }: ProductInput & { keepImageUrls: string[] },
  images: Buffer[],
): Promise<void> {
  checkImageCount(keepImageUrls.length + images.length);
  rejectContact(input.ownerNote, "한 줄에");
  const names = await saveImages(PRODUCT_IMAGES, images);
  const { product, wishers, offers } = await withTransaction(async (conn) => {
    const product = await lockMyProduct(conn, userId, id);
    if (!product) throw productNotFound();
    checkEditable(product.status);
    checkPrice(input.price, product.listPrice);
    if (keepImageUrls.some((url) => !product.imageUrls.includes(url))) {
      throw new AppError(409, "IMAGE_CHANGED", "상품 사진이 바뀌었습니다. 새로고침한 뒤 다시 수정해 주세요.");
    }
    const imageUrls = [...keepImageUrls, ...names.map(toUrl)];
    if (!(await updateMemberProduct(conn, id, { ...input, imageUrls }))) throw inTrade();
    return {
      product,
      wishers: input.price < product.price ? await findWishers(conn, product.bookId) : [],
      offers: input.price === product.price ? [] : await expireWaitingOffers(conn, id),
    };
  }).catch(async (error) => {
    await removeImages(PRODUCT_IMAGES, names);
    throw error;
  });
  await removeImages(PRODUCT_IMAGES, product.imageUrls.filter((url) => !keepImageUrls.includes(url)).map(toName));
  await notifyPriceDrop(
    wishers.filter((wisher) => wisher.userId !== userId),
    { type: "MEMBER", bookId: product.bookId, title: product.title, grade: input.grade, price: input.price },
    product.price,
  );
  await notifyPriceChanged(offers);
}

// 판매 중이거나 관리자가 숨긴 상품만 삭제한다.
export async function deleteProduct(userId: number, id: number): Promise<void> {
  const imageUrls = await withTransaction(async (conn) => {
    const product = await lockMyProduct(conn, userId, id);
    if (!product) throw productNotFound();
    if (!(await markProductDeleted(conn, id))) throw inTrade();
    return product.imageUrls;
  });
  await removeImages(PRODUCT_IMAGES, imageUrls.map(toName));
}

// 탈퇴하는 회원의 숨긴 상품을 삭제한다 (FR-UM-07). 저장이 끝난 뒤에 지울 사진 이름을 돌려준다.
export async function deleteHiddenProducts(conn: PoolConnection, sellerId: number): Promise<string[]> {
  const products = await lockHiddenProducts(conn, sellerId);
  for (const { id } of products) await markProductDeleted(conn, id);
  return products.flatMap(({ imageUrls }) => imageUrls.map(toName));
}

// 판매가를 정할 때 참고할 가격 (FR-MK-14). 거래가 없으면 grades가 비고, 새 책을 팔지 않으면 newPrice가 null이다.
export async function recentTrades(isbn: string) {
  const [rows, newPrice] = await Promise.all([findRecentTrades(isbn, MAX_TRADES), findNewPrice(isbn)]);
  const grades = GRADES.flatMap((grade) => {
    const trades = rows.filter((row) => row.grade === grade);
    if (trades.length === 0) return [];
    const { averagePrice, count } = trades[0]!;
    return [{ grade, averagePrice, count, trades: trades.map(({ price, completedAt }) => ({ price, completedAt })) }];
  });
  return { grades, newPrice };
}
