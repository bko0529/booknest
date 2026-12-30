import { findPointBalance } from "../points/points.repository.ts";
import { withOfferPrices } from "../price-offers/price-offers.service.ts";
import { findOrderProducts } from "./order-preview.repository.ts";
import { type OrderLine, quoteOrder } from "./order-quote.ts";
import { addOwnStock, findPendingOrders } from "./pending-orders.repository.ts";

// 결제하기 전에 보여줄 금액을 계산한다. 살 수 없는 상품이 있으면 어떤 상품인지 알려준다.
export async function previewOrder(userId: number, lines: OrderLine[], pointAmount: number) {
  const productIds = lines.map((line) => line.productId);
  // 같은 상품을 다시 결제하면 이전 주문은 취소되므로, 그 주문이 잡은 재고와 적립금도 쓸 수 있다.
  const pending = (await findPendingOrders(userId)).filter((order) =>
    order.items.some((item) => productIds.includes(item.productId)),
  );
  const products = (await withOfferPrices(userId, await findOrderProducts(productIds))).map((product) => addOwnStock(product, pending));
  const balance = pending.reduce((sum, order) => sum + order.pointUsed, await findPointBalance(userId));
  return quoteOrder(userId, lines, products, { amount: pointAmount, balance });
}
