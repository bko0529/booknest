import { withTransaction } from "../../db.ts";
import { AppError } from "../../middlewares/error.ts";
import { findCart, insertCartItem } from "../cart/cart.repository.ts";
import { cartStatus } from "../cart/cart.service.ts";
import { findOrderProducts } from "../orders/order-preview.repository.ts";
import { quoteOrder } from "../orders/order-quote.ts";
import { addOwnStock, findPendingOrders } from "../orders/pending-orders.repository.ts";
import { withOfferPrices } from "../price-offers/price-offers.service.ts";
import { lockUser } from "../users/users.repository.ts";
import { type CartBook, type Conditions, deleteCartItems, findCartBooks, findOffers } from "./cart-combinations.repository.ts";
import { findCheapest } from "./combination.ts";

const MIN_BOOKS = 2;
const MAX_BOOKS = 10;
// 적립금은 계산에 넣지 않는다.
const NO_POINT = { amount: 0, balance: 0 };

// 같은 도서를 2권 이상 담았는지. 수량이 2 이상이거나, 새 책과 중고처럼 상품이 여러 개일 때이다.
const isDuplicated = (cart: CartBook[], bookId: number) =>
  cart.filter((item) => item.bookId === bookId).reduce((sum, item) => sum + item.quantity, 0) > 1;

type Quote = ReturnType<typeof quoteOrder>;
const toResult = ({ groups, itemsAmount, discountAmount, shippingFee, payAmount }: Quote) => ({
  groups, itemsAmount, discountAmount, shippingFee, totalAmount: payAmount,
});

// 장바구니에서 고른 상품을 같은 도서의 다른 상품으로 바꿔, 총 금액이 가장 적은 조합을 찾는다 (FR-OR-11).
export async function findCombination(userId: number, selected: number[], conditions: Conditions) {
  const pending = await findPendingOrders(userId);
  const cart = (await withOfferPrices(userId, await findCart(userId))).map((row) => addOwnStock(row, pending));
  const chosen = cart.filter((item) => selected.includes(item.productId));
  if (chosen.length !== new Set(selected).size) {
    throw new AppError(409, "CART_CHANGED", "장바구니가 바뀌었습니다. 장바구니에서 다시 골라 주세요.");
  }
  const toBook = ({ bookId, title }: { bookId: number; title: string }) => ({ bookId, title });
  const duplicated = [...new Map(chosen.filter((item) => isDuplicated(cart, item.bookId)).map((item) => [item.bookId, toBook(item)])).values()];
  const single = chosen.filter((item) => !isDuplicated(cart, item.bookId));
  if (single.length < MIN_BOOKS || single.length > MAX_BOOKS) {
    const note = duplicated.length > 0 ? " 2권 이상 담은 도서는 조합을 찾을 수 없습니다." : "";
    throw new AppError(400, "INVALID_BOOK_COUNT", `서로 다른 도서를 ${MIN_BOOKS}권부터 ${MAX_BOOKS}권까지 골라 주세요.${note}`);
  }

  const products = await withOfferPrices(userId, await findOffers(userId, single.map((item) => item.bookId), conditions));
  const offers = products
    .map((product) => addOwnStock(product, pending))
    .filter((product) => cartStatus(product, 1, userId) === "AVAILABLE");
  const matched = single.filter((item) => offers.some((offer) => offer.bookId === item.bookId));
  const unmatched = single.filter((item) => !matched.includes(item)).map(toBook);
  if (matched.length === 0) return { duplicated, unmatched, current: null, best: null, isBetter: false };

  // 조건에 맞는 상품이 없는 도서는 두 금액에서 모두 뺀다. 그래야 같은 도서끼리 비교한다.
  const quote = (items: typeof offers) =>
    quoteOrder(userId, items.map(({ productId }) => ({ productId, quantity: 1 })), items, NO_POINT);
  const current = quote(matched);
  const best = quote(findCheapest(offers));
  const isBetter =
    best.payAmount < current.payAmount || (best.payAmount === current.payAmount && best.groups.length < current.groups.length);
  return { duplicated, unmatched, current: toResult(current), best: toResult(best), isBetter };
}

export type Applied = { items: { productId: number; price: number }[]; totalAmount: number };

// 찾은 조합으로 장바구니를 바꾼다. 화면에서 본 상태와 금액이 하나라도 달라졌으면 아무것도 바꾸지 않는다.
export async function applyCombination(userId: number, { items, totalAmount }: Applied): Promise<void> {
  const changed = () =>
    new AppError(409, "COMBINATION_CHANGED", "그사이 상품의 상태나 가격이 바뀌었습니다. 조합을 다시 찾아 주세요.");
  await withTransaction(async (conn) => {
    await lockUser(conn, userId);
    const cart = await findCartBooks(conn, userId);
    const pending = await findPendingOrders(userId, conn);
    const found = await findOrderProducts(items.map(({ productId }) => productId), conn);
    const products = (await withOfferPrices(userId, found, conn)).map((product) => addOwnStock(product, pending));

    const bookIds = new Set(found.map((product) => product.bookId));
    const replaced = cart.filter((item) => bookIds.has(item.bookId));
    if (found.length !== items.length || bookIds.size !== items.length || replaced.length !== items.length) throw changed();
    if (replaced.some((item) => item.quantity !== 1)) throw changed();
    if (items.some((item) => products.find(({ productId }) => productId === item.productId)!.price !== item.price)) throw changed();
    if (quoteAmount(userId, products) !== totalAmount) throw changed();

    const kept = replaced.filter((item) => items.some(({ productId }) => productId === item.productId));
    await deleteCartItems(conn, userId, replaced.filter((item) => !kept.includes(item)).map((item) => item.productId));
    for (const { productId, price } of found) {
      if (kept.some((item) => item.productId === productId)) continue;
      await insertCartItem(conn, { userId, productId, quantity: 1, price });
    }
  });
}

// 살 수 없는 상품이 있으면 null
function quoteAmount(userId: number, products: Parameters<typeof quoteOrder>[2]): number | null {
  try {
    return quoteOrder(userId, products.map(({ productId }) => ({ productId, quantity: 1 })), products, NO_POINT).payAmount;
  } catch (error) {
    if (error instanceof AppError) return null;
    throw error;
  }
}
