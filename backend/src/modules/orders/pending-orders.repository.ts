import type { RowDataPacket } from "mysql2";
import type { PoolConnection } from "mysql2/promise";
import { pool } from "../../db.ts";
import type { ProductState } from "../cart/cart.repository.ts";

export type PendingOrder = {
  id: number;
  userId: number;
  pointUsed: number;
  paymentKey: string | null;
  // 상품 번호가 작은 순서로 들어 있다.
  items: { productId: number; type: ProductState["type"]; quantity: number }[];
};

// 회원이 결제를 시작하고 아직 끝내지 않은 주문. 재고, 중고 상품, 적립금을 잡고 있다.
export async function findPendingOrders(
  userId: number,
  conn: Pick<PoolConnection, "execute"> = pool,
): Promise<PendingOrder[]> {
  const [rows] = await conn.execute<RowDataPacket[]>(
    `SELECT o.id, o.point_used AS pointUsed, o.payment_key AS paymentKey, oi.product_id AS productId, oi.quantity, p.type
       FROM orders o JOIN order_items oi ON oi.order_id = o.id JOIN products p ON p.id = oi.product_id
      WHERE o.user_id = ? AND o.status = 'PENDING' ORDER BY o.id, oi.product_id`,
    [userId],
  );
  const orders = new Map<number, PendingOrder>();
  for (const { id, pointUsed, paymentKey, productId, type, quantity } of rows) {
    const order: PendingOrder = orders.get(id) ?? { id, userId, pointUsed, paymentKey, items: [] };
    order.items.push({ productId, type, quantity });
    orders.set(id, order);
  }
  return [...orders.values()];
}

// 내가 결제하다 만 주문이 잡은 재고는 내가 다시 살 수 있으므로 더해서 보여준다 (FR-OR-08).
export function addOwnStock<T extends ProductState & { productId: number }>(product: T, pending: PendingOrder[]): T {
  const own = pending
    .flatMap((order) => order.items)
    .filter((item) => item.productId === product.productId)
    .reduce((sum, item) => sum + item.quantity, 0);
  if (product.type !== "NEW" || own === 0) return product;
  return {
    ...product,
    stock: (product.stock ?? 0) + own,
    status: product.status === "SOLD_OUT" ? "ON_SALE" : product.status,
  };
}
