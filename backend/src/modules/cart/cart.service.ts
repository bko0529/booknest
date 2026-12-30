import { withTransaction } from "../../db.ts";
import { AppError } from "../../middlewares/error.ts";
import { calculateBundleDiscount } from "../bundle-discounts/bundle-discount.ts";
import { addOwnStock, findPendingOrders } from "../orders/pending-orders.repository.ts";
import { withOfferPrices } from "../price-offers/price-offers.service.ts";
import { lockUser } from "../users/users.repository.ts";
import {
  findCart,
  findProduct,
  findQuantity,
  insertCartItem,
  type Product,
  type ProductState,
  updateQuantity,
} from "./cart.repository.ts";
import { bundleBySeller, calculateShippingFee, sumAmount } from "./shipping-fee.ts";

// 화면에 보여줄 상태. AVAILABLE만 살 수 있다.
export type CartStatus = "AVAILABLE" | "NOT_ENOUGH_STOCK" | "SOLD_OUT" | "HELD" | "SOLD" | "STOPPED";

export function cartStatus(product: ProductState, quantity: number, userId: number): CartStatus {
  switch (product.status) {
    case "ON_SALE":
      return product.type === "NEW" && quantity > (product.stock ?? 0) ? "NOT_ENOUGH_STOCK" : "AVAILABLE";
    case "HELD":
      // 내가 결제하다 만 상품은 다시 결제할 수 있다 (FR-OR-08).
      return product.heldBy === userId ? "AVAILABLE" : "HELD";
    case "HIDDEN":
      return "STOPPED";
    case "DELETED":
      return "SOLD";
    default:
      return product.status;
  }
}

function assertAvailable(product: Product, quantity: number, userId: number): void {
  switch (cartStatus(product, quantity, userId)) {
    case "AVAILABLE":
      return;
    case "NOT_ENOUGH_STOCK":
      throw new AppError(409, "OUT_OF_STOCK", "재고보다 많은 수량은 담을 수 없습니다. 수량을 줄여 주세요.");
    case "SOLD_OUT":
      throw new AppError(409, "OUT_OF_STOCK", "품절된 상품입니다.");
    case "HELD":
      throw new AppError(409, "PRODUCT_HELD", "이미 거래 중인 상품입니다.");
    default:
      throw new AppError(409, "NOT_ON_SALE", "지금 판매하지 않는 상품입니다.");
  }
}

const usedQuantityError = () => new AppError(400, "INVALID_INPUT", "중고 상품은 1개씩만 담을 수 있습니다.");

export async function addToCart(userId: number, productId: number, quantity: number): Promise<void> {
  await withTransaction(async (conn) => {
    // 같은 회원이 동시에 담아도 수량이 재고를 넘지 않게 한 번에 하나씩 처리한다.
    await lockUser(conn, userId);
    const product = await findProduct(conn, productId);
    if (!product) throw new AppError(404, "PRODUCT_NOT_FOUND", "상품을 찾을 수 없습니다.");
    if (product.sellerId === userId) throw new AppError(409, "OWN_PRODUCT", "내가 판매하는 상품은 담을 수 없습니다.");
    if (product.type !== "NEW" && quantity !== 1) throw usedQuantityError();

    const before = await findQuantity(conn, userId, productId);
    if (before !== null && product.type !== "NEW") {
      throw new AppError(409, "ALREADY_IN_CART", "이미 장바구니에 담긴 상품입니다.");
    }
    const total = (before ?? 0) + quantity;
    if (before !== null && cartStatus(product, total, userId) === "NOT_ENOUGH_STOCK") {
      throw new AppError(409, "OUT_OF_STOCK", `이미 ${before}개를 담았습니다. 합한 수량이 재고보다 많아 담을 수 없습니다.`);
    }
    assertAvailable(product, total, userId);

    const item = { userId, productId, quantity: total, price: product.price };
    if (before === null) await insertCartItem(conn, item);
    else await updateQuantity(conn, item);
  });
}

export async function changeQuantity(userId: number, productId: number, quantity: number): Promise<void> {
  await withTransaction(async (conn) => {
    await lockUser(conn, userId);
    const product = await findProduct(conn, productId);
    if (!product || (await findQuantity(conn, userId, productId)) === null) {
      throw new AppError(404, "CART_ITEM_NOT_FOUND", "장바구니에 없는 상품입니다.");
    }
    if (product.type !== "NEW") throw usedQuantityError();
    assertAvailable(product, quantity, userId);
    await updateQuantity(conn, { userId, productId, quantity });
  });
}

// 보내는 사람별로 묶고 선택한 상품의 금액을 계산한다. selected가 없으면 살 수 있는 상품을 모두 선택한다.
export async function getCart(userId: number, selected?: number[]) {
  const pending = await findPendingOrders(userId);
  const cart = (await withOfferPrices(userId, await findCart(userId))).map((row) => addOwnStock(row, pending));
  const groups = bundleBySeller(cart).map(([sellerId, rows]) => {
    const items = rows.map((row) => {
      const status = cartStatus(row, row.quantity, userId);
      return { row, status, selected: status === "AVAILABLE" && (selected?.includes(row.productId) ?? true) };
    });
    const chosen = items.filter((item) => item.selected).map((item) => item.row);
    return {
      sellerId,
      sellerNickname: rows[0]!.sellerNickname,
      itemsAmount: sumAmount(chosen),
      bundleDiscount: rows[0]!.bundleDiscount,
      discountAmount: calculateBundleDiscount(rows[0]!.bundleDiscount, chosen),
      shippingFee: calculateShippingFee(sellerId, chosen),
      items: items.map(({ row, status, selected }) => ({
        productId: row.productId,
        bookId: row.bookId,
        title: row.title,
        coverUrl: row.coverUrl,
        type: row.type,
        grade: row.grade,
        price: row.price,
        offered: row.offered,
        priceWhenAdded: row.priceWhenAdded,
        quantity: row.quantity,
        status,
        selected,
      })),
    };
  });

  const itemsAmount = groups.reduce((sum, group) => sum + group.itemsAmount, 0);
  const discountAmount = groups.reduce((sum, group) => sum + group.discountAmount, 0);
  const shippingFee = groups.reduce((sum, group) => sum + group.shippingFee, 0);
  return { groups, itemsAmount, discountAmount, shippingFee, totalAmount: itemsAmount - discountAmount + shippingFee };
}
