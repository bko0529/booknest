import type { PoolConnection } from "mysql2/promise";
import { withTransaction } from "../../db.ts";
import { AppError } from "../../middlewares/error.ts";
import { notify, shorten } from "../notifications/notifications.service.ts";
import { lockActiveUser } from "../users/account.service.ts";
import {
  type EndedOffer,
  findEndedOffers,
  findOffer,
  findOfferPrices,
  findOfferStatuses,
  findReceivedOffers,
  insertOffer,
  lockOfferedProduct,
  markAccepted,
  markExpired,
  markRejected,
  type Offer,
} from "./price-offers.repository.ts";

const PAGE_SIZE = 20;
const MAX_OFFERS = 3;
const won = (value: number) => `${value.toLocaleString("ko-KR")}원`;
const offerNotFound = () => new AppError(404, "OFFER_NOT_FOUND", "가격 제안을 찾을 수 없습니다.");

// 판매가의 50% 이상, 판매가 미만만 제안할 수 있다 (FR-MK-17).
export function checkOfferPrice(price: number, listedPrice: number): void {
  if (price * 2 >= listedPrice && price < listedPrice) return;
  throw new AppError(
    400,
    "PRICE_OUT_OF_RANGE",
    `판매가(${won(listedPrice)})의 50% 이상, 판매가 미만으로 제안해 주세요.`,
  );
}

export async function makeOffer(buyerId: number, productId: number, price: number): Promise<{ id: number }> {
  // 기한이 지난 제안이 새 제안을 막지 않게 먼저 정리한다.
  await expireOffers(productId);
  const { id, sellerId, title } = await withTransaction(async (conn) => {
    await lockActiveUser(conn, buyerId);
    const product = await lockOfferedProduct(conn, productId);
    if (!product || product.status === "HIDDEN" || product.status === "DELETED") {
      throw new AppError(404, "PRODUCT_NOT_FOUND", "회원 중고 상품을 찾을 수 없습니다.");
    }
    if (product.sellerId === buyerId) {
      throw new AppError(409, "OWN_PRODUCT", "내가 판매하는 상품에는 제안할 수 없습니다.");
    }
    if (product.status !== "ON_SALE") {
      throw new AppError(409, "NOT_ON_SALE", "판매 중인 상품에만 제안할 수 있습니다.");
    }
    if (!product.acceptsOffers) {
      throw new AppError(409, "OFFERS_NOT_ACCEPTED", "가격 제안을 받지 않는 상품입니다.");
    }
    const statuses = await findOfferStatuses(conn, productId, buyerId);
    if (statuses.includes("WAITING")) {
      throw new AppError(409, "OFFER_WAITING", "이미 답을 기다리는 제안이 있습니다.");
    }
    if (statuses.includes("ACCEPTED")) {
      throw new AppError(409, "OFFER_ACCEPTED", "이미 수락된 제안이 있습니다. 그 가격으로 구매해 주세요.");
    }
    if (statuses.length >= MAX_OFFERS) {
      throw new AppError(409, "OFFER_LIMIT", `한 상품에는 ${MAX_OFFERS}번까지 제안할 수 있습니다.`);
    }
    checkOfferPrice(price, product.price);
    return { ...product, id: await insertOffer(conn, { productId, buyerId, price }) };
  });
  await notify([sellerId], {
    type: "TRADE",
    title: "가격 제안 등록",
    content: `「${shorten(title)}」 상품에 ${won(price)} 제안이 들어왔습니다. 48시간 안에 답해 주세요.`,
    linkPath: "/my-shop/offers",
  });
  return { id };
}

// 상품을 잠근 뒤에 답한다. 판매 중이 아니거나 이미 끝난 제안이면 답할 수 없다.
async function reply(
  sellerId: number,
  id: number,
  save: (conn: PoolConnection, id: number) => Promise<boolean>,
): Promise<Offer> {
  const offer = await findOffer(id);
  if (!offer) throw offerNotFound();
  await withTransaction(async (conn) => {
    const product = await lockOfferedProduct(conn, offer.productId);
    if (product?.sellerId !== sellerId) throw offerNotFound();
    if (product.status === "HELD") {
      throw new AppError(409, "PRODUCT_HELD", "다른 회원이 결제하고 있는 상품입니다. 잠시 뒤에 다시 시도해 주세요.");
    }
    if (product.status !== "ON_SALE" || !(await save(conn, id))) {
      throw new AppError(409, "OFFER_CLOSED", "이미 답했거나 만료된 제안입니다.");
    }
  });
  return offer;
}

const toBuyer = ({ buyerId, bookId }: Offer, title: string, content: string) =>
  notify([buyerId], { type: "TRADE", title, content, linkPath: `/books/${bookId}` });

export async function acceptOffer(sellerId: number, id: number): Promise<void> {
  const offer = await reply(sellerId, id, markAccepted);
  await toBuyer(
    offer,
    "가격 제안 수락",
    `「${shorten(offer.title)}」 상품을 24시간 동안 ${won(offer.price)}에 살 수 있습니다. 맡아 두지 않으므로 다른 회원이 먼저 살 수 있습니다.`,
  );
}

export async function rejectOffer(sellerId: number, id: number): Promise<void> {
  const offer = await reply(sellerId, id, markRejected);
  await toBuyer(offer, "가격 제안 거절", `「${shorten(offer.title)}」 상품의 ${won(offer.price)} 제안이 거절되었습니다.`);
}

const notifyExpired = (offer: Offer, reason: string) =>
  toBuyer(offer, "가격 제안 만료", `「${shorten(offer.title)}」 상품의 ${won(offer.price)} 제안이 만료되었습니다. ${reason}`);

export async function notifyPriceChanged(offers: Offer[]): Promise<void> {
  for (const offer of offers) await notifyExpired(offer, "판매가가 바뀌었습니다.");
}

function expiredReason({ status, productStatus }: EndedOffer): string {
  if (productStatus !== "ON_SALE" && productStatus !== "HELD") return "더 이상 판매하지 않는 상품입니다.";
  return status === "WAITING" ? "48시간 안에 답이 없었습니다." : "24시간 안에 구매하지 않았습니다.";
}

// 예약 작업: 답변 기한이나 구매 기한이 지난 제안을 만료한다. 한 건이 실패해도 나머지는 계속한다.
export async function expireOffers(productId?: number): Promise<void> {
  for (const offer of await findEndedOffers(productId)) {
    try {
      const expired = await withTransaction(async (conn) => {
        await lockOfferedProduct(conn, offer.productId);
        return markExpired(conn, offer);
      });
      if (expired) await notifyExpired(offer, expiredReason(offer));
    } catch (error) {
      console.error(`가격 제안 만료 실패: ${offer.id}`, error);
    }
  }
}

export async function listReceived(sellerId: number, page: number) {
  return { ...(await findReceivedOffers(sellerId, page, PAGE_SIZE)), page, pageSize: PAGE_SIZE };
}

// 수락된 제안이 있으면 그 가격으로 바꾼다. 판매가가 더 싸졌으면 판매가로 산다.
export async function withOfferPrices<T extends { productId: number; price: number }>(
  buyerId: number,
  products: T[],
  conn?: PoolConnection,
): Promise<(T & { offered: boolean })[]> {
  const offers = await findOfferPrices(buyerId, products.map(({ productId }) => productId), conn);
  return products.map((product) => {
    const price = Math.min(product.price, offers.get(product.productId) ?? product.price);
    return { ...product, price, offered: price < product.price };
  });
}
