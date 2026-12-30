import { AppError } from "../../middlewares/error.ts";
import { calculateBundleDiscount } from "../bundle-discounts/bundle-discount.ts";
import { type CartStatus, cartStatus } from "../cart/cart.service.ts";
import { bundleBySeller, calculateShippingFee, sumAmount } from "../cart/shipping-fee.ts";
import { checkPointUse } from "../points/points.service.ts";
import type { OrderProduct } from "./order-preview.repository.ts";

export type OrderLine = { productId: number; quantity: number };

const MAX_AMOUNT = 1_000_000_000;

const problems: Record<Exclude<CartStatus, "AVAILABLE">, string> = {
  NOT_ENOUGH_STOCK: "재고가 부족합니다.",
  SOLD_OUT: "품절된 상품입니다.",
  HELD: "이미 거래 중인 상품입니다.",
  SOLD: "판매 완료된 상품입니다.",
  STOPPED: "판매 중지된 상품입니다.",
};

export const productNotFound = () => new AppError(404, "PRODUCT_NOT_FOUND", "상품을 찾을 수 없습니다.");

// 살 수 있는지 확인하고 금액을 계산한다. 결제 전 안내와 주문 생성이 함께 쓴다.
export function quoteOrder(
  userId: number,
  lines: OrderLine[],
  products: OrderProduct[],
  point: { amount: number; balance: number },
) {
  const items = lines.map(({ productId, quantity }) => {
    const product = products.find((found) => found.productId === productId);
    if (!product) throw productNotFound();
    const fail = (status: number, code: string, message: string) =>
      new AppError(status, code, `${product.title}: ${message}`);
    if (product.sellerId === userId) throw fail(409, "OWN_PRODUCT", "내가 판매하는 상품은 살 수 없습니다.");
    if (product.type !== "NEW" && quantity !== 1) throw fail(400, "INVALID_INPUT", "중고 상품은 1개씩만 살 수 있습니다.");
    const status = cartStatus(product, quantity, userId);
    if (status !== "AVAILABLE") throw fail(409, "NOT_PURCHASABLE", problems[status]);
    return { ...product, quantity };
  });

  const groups = bundleBySeller(items).map(([sellerId, bundle]) => ({
    sellerId,
    sellerNickname: bundle[0]!.sellerNickname,
    itemsAmount: sumAmount(bundle),
    bundleDiscount: bundle[0]!.bundleDiscount,
    discountAmount: calculateBundleDiscount(bundle[0]!.bundleDiscount, bundle),
    shippingFee: calculateShippingFee(sellerId, bundle),
    items: bundle.map(({ productId, bookId, title, coverUrl, type, grade, price, offered, quantity }) => ({
      productId, bookId, title, coverUrl, type, grade, price, offered, quantity,
    })),
  }));
  const itemsAmount = groups.reduce((sum, group) => sum + group.itemsAmount, 0);
  const discountAmount = groups.reduce((sum, group) => sum + group.discountAmount, 0);
  const shippingFee = groups.reduce((sum, group) => sum + group.shippingFee, 0);
  if (itemsAmount > MAX_AMOUNT) {
    throw new AppError(400, "AMOUNT_TOO_LARGE", "한 번에 10억 원까지 살 수 있습니다. 수량을 줄여 주세요.");
  }
  checkPointUse(point.amount, { balance: point.balance, itemsAmount: itemsAmount - discountAmount });

  return {
    groups,
    itemsAmount,
    discountAmount,
    shippingFee,
    pointUsed: point.amount,
    payAmount: itemsAmount - discountAmount + shippingFee - point.amount,
    pointBalance: point.balance,
  };
}
