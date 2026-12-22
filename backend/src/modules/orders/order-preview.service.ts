import { AppError } from "../../middlewares/error.ts";
import { type CartStatus, cartStatus } from "../cart/cart.service.ts";
import { bundleBySeller, calculateShippingFee, sumAmount } from "../cart/shipping-fee.ts";
import { findPointBalance } from "../points/points.repository.ts";
import { checkPointUse } from "../points/points.service.ts";
import { findOrderProducts } from "./order-preview.repository.ts";

export type OrderLine = { productId: number; quantity: number };

const problems: Record<Exclude<CartStatus, "AVAILABLE">, string> = {
  NOT_ENOUGH_STOCK: "재고가 부족합니다.",
  SOLD_OUT: "품절된 상품입니다.",
  HELD: "이미 거래 중인 상품입니다.",
  SOLD: "판매 완료된 상품입니다.",
  STOPPED: "판매 중지된 상품입니다.",
};

// 결제하기 전에 보여줄 금액을 계산한다. 살 수 없는 상품이 있으면 어떤 상품인지 알려준다.
export async function previewOrder(userId: number, lines: OrderLine[], pointAmount: number) {
  const products = new Map((await findOrderProducts(lines.map((line) => line.productId))).map((p) => [p.productId, p]));
  const items = lines.map(({ productId, quantity }) => {
    const product = products.get(productId);
    if (!product) throw new AppError(404, "PRODUCT_NOT_FOUND", "상품을 찾을 수 없습니다.");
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
    shippingFee: calculateShippingFee(sellerId, bundle),
    items: bundle.map(({ productId, bookId, title, coverUrl, type, grade, price, quantity }) => ({
      productId, bookId, title, coverUrl, type, grade, price, quantity,
    })),
  }));
  const itemsAmount = groups.reduce((sum, group) => sum + group.itemsAmount, 0);
  const shippingFee = groups.reduce((sum, group) => sum + group.shippingFee, 0);
  const pointBalance = await findPointBalance(userId);
  checkPointUse(pointAmount, { balance: pointBalance, itemsAmount });

  return {
    groups,
    itemsAmount,
    shippingFee,
    pointUsed: pointAmount,
    payAmount: itemsAmount + shippingFee - pointAmount,
    pointBalance,
  };
}
