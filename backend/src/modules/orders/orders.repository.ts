import type { ResultSetHeader, RowDataPacket } from "mysql2";
import type { PoolConnection } from "mysql2/promise";
import { pool } from "../../db.ts";
import type { ProductState } from "../cart/cart.repository.ts";

export type Order = {
  id: number;
  orderNo: string;
  status: "PENDING" | "PAID" | "FAILED";
  payAmount: number;
  paymentMethod: string | null;
};
export type NewOrder = {
  orderNo: string;
  userId: number;
  itemsAmount: number;
  discountAmount: number;
  shippingFee: number;
  pointUsed: number;
  payAmount: number;
  recipient: string;
  phone: string;
  zipcode: string;
  address: string;
  deliveryMessage: string | null;
};
type LockedProduct = ProductState & { productId: number; price: number; shippingFee: number | null };

async function changed(conn: Pick<PoolConnection, "execute">, sql: string, values: (string | number | null)[]) {
  const [result] = await conn.execute<ResultSetHeader>(sql, values);
  return result.affectedRows === 1;
}

// 구매자를 잠그고, 판매자는 지워지지 않게만 잡아 둔다.
// 서로의 책을 동시에 사도 멈추지 않게 회원 번호가 작은 것부터 잠근다. 회원마다 지금 정해 둔 묶음 할인 금액을 돌려준다.
export async function lockBuyerAndSellers(
  conn: PoolConnection,
  buyerId: number,
  sellerIds: number[],
): Promise<Map<number, number | null>> {
  const bundleDiscounts = new Map<number, number | null>();
  for (const id of [...new Set([buyerId, ...sellerIds])].sort((a, b) => a - b)) {
    const [rows] = await conn.execute<RowDataPacket[]>(
      `SELECT bundle_discount AS amount FROM users WHERE id = ? FOR ${id === buyerId ? "UPDATE" : "SHARE"}`,
      [id],
    );
    bundleDiscounts.set(id, rows[0]?.amount ?? null);
  }
  return bundleDiscounts;
}

// 상품 번호가 작은 것부터 잠그고 지금 값을 읽는다.
export async function lockProducts(conn: PoolConnection, productIds: number[]): Promise<LockedProduct[]> {
  const products: LockedProduct[] = [];
  for (const id of [...new Set(productIds)].sort((a, b) => a - b)) {
    const [rows] = await conn.execute<RowDataPacket[]>(
      `SELECT id AS productId, type, status, stock, held_by AS heldBy, price, shipping_fee AS shippingFee
         FROM products WHERE id = ? FOR UPDATE`,
      [id],
    );
    if (rows[0]) products.push(rows[0] as LockedProduct);
  }
  return products;
}

// 재고가 충분할 때만 뺀다. 0권이 되면 품절로 바꾼다. (MySQL은 앞에서 바꾼 stock으로 뒤를 계산한다.)
export const takeStock = (conn: PoolConnection, productId: number, quantity: number) =>
  changed(
    conn,
    `UPDATE products SET stock = stock - ?, status = IF(stock = 0, 'SOLD_OUT', status)
      WHERE id = ? AND type = 'NEW' AND status = 'ON_SALE' AND stock >= ?`,
    [quantity, productId, quantity],
  );

export const returnStock = (conn: PoolConnection, productId: number, quantity: number) =>
  changed(
    conn,
    `UPDATE products SET stock = stock + ?, status = IF(status = 'SOLD_OUT', 'ON_SALE', status)
      WHERE id = ? AND type = 'NEW'`,
    [quantity, productId],
  );

// 중고 상품을 10분 동안 다른 회원이 사지 못하게 잡는다.
export const holdProduct = (conn: PoolConnection, productId: number, userId: number) =>
  changed(
    conn,
    `UPDATE products SET status = 'HELD', held_by = ?, held_until = NOW() + INTERVAL 10 MINUTE
      WHERE id = ? AND type <> 'NEW' AND status = 'ON_SALE'`,
    [userId, productId],
  );

const endHold = (status: "ON_SALE" | "SOLD") => (conn: PoolConnection, productId: number, userId: number) =>
  changed(
    conn,
    "UPDATE products SET status = ?, held_by = NULL, held_until = NULL WHERE id = ? AND status = 'HELD' AND held_by = ?",
    [status, productId, userId],
  );
export const releaseProduct = endHold("ON_SALE");
export const sellProduct = endHold("SOLD");

export async function insertOrder(conn: PoolConnection, order: NewOrder): Promise<number> {
  const [result] = await conn.execute<ResultSetHeader>(
    `INSERT INTO orders (order_no, user_id, items_amount, discount_amount, shipping_amount, point_used, pay_amount,
                         recipient, recipient_phone, zipcode, address, delivery_message, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW() + INTERVAL 10 MINUTE)`,
    [
      order.orderNo, order.userId, order.itemsAmount, order.discountAmount, order.shippingFee, order.pointUsed,
      order.payAmount, order.recipient, order.phone, order.zipcode, order.address, order.deliveryMessage,
    ],
  );
  return result.insertId;
}

export async function insertDelivery(
  conn: PoolConnection,
  delivery: { orderId: number; sellerId: number | null; shippingFee: number; discount: number; shipDeadline: Date | null },
): Promise<number> {
  const [result] = await conn.execute<ResultSetHeader>(
    "INSERT INTO deliveries (order_id, seller_id, shipping_fee, discount_amount, ship_deadline) VALUES (?, ?, ?, ?, ?)",
    [delivery.orderId, delivery.sellerId, delivery.shippingFee, delivery.discount, delivery.shipDeadline],
  );
  return result.insertId;
}

export async function insertOrderItem(
  conn: PoolConnection,
  item: {
    orderId: number;
    deliveryId: number;
    productId: number;
    quantity: number;
    price: number;
    discount: number;
    pointUsed: number;
  },
): Promise<void> {
  await conn.execute(
    `INSERT INTO order_items (order_id, delivery_id, product_id, quantity, unit_price, discount_amount, point_used)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [item.orderId, item.deliveryId, item.productId, item.quantity, item.price, item.discount, item.pointUsed],
  );
}

// 내 주문이 아니거나 없으면 null
export async function findOrder(userId: number, id: number): Promise<Order | null> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT id, order_no AS orderNo, status, pay_amount AS payAmount, payment_method AS paymentMethod
       FROM orders WHERE id = ? AND user_id = ?`,
    [id, userId],
  );
  return (rows[0] as Order | undefined) ?? null;
}

// 결제 확인을 한 번만 하도록 결제 번호를 먼저 적는다. 이미 적혀 있거나 10분이 지났으면 false
export const claimPayment = (id: number, paymentKey: string) =>
  changed(
    pool,
    `UPDATE orders SET payment_key = ?
      WHERE id = ? AND status = 'PENDING' AND payment_key IS NULL AND expires_at > NOW()`,
    [paymentKey, id],
  );

export const markPaid = (conn: PoolConnection, id: number, paymentMethod: string) =>
  changed(
    conn,
    "UPDATE orders SET status = 'PAID', paid_at = NOW(), payment_method = ? WHERE id = ? AND status = 'PENDING'",
    [paymentMethod, id],
  );

// 회원 중고를 보낼 판매 회원과 발송 기한
export async function findSellersToShip(orderId: number): Promise<{ sellerId: number; shipDeadline: Date }[]> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT seller_id AS sellerId, ship_deadline AS shipDeadline FROM deliveries
      WHERE order_id = ? AND seller_id IS NOT NULL ORDER BY id`,
    [orderId],
  );
  return rows as { sellerId: number; shipDeadline: Date }[];
}

export const markFailed = (conn: PoolConnection, id: number) =>
  changed(conn, "UPDATE orders SET status = 'FAILED' WHERE id = ? AND status = 'PENDING'", [id]);

export async function deleteCartItems(conn: PoolConnection, userId: number, productIds: number[]): Promise<void> {
  await conn.query("DELETE FROM cart_items WHERE user_id = ? AND product_id IN (?)", [userId, productIds]);
}

// 10분 안에 결제하지 않은 주문
export async function findExpiredOrders(): Promise<{ id: number; userId: number }[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT id, user_id AS userId FROM orders WHERE status = 'PENDING' AND expires_at <= NOW() ORDER BY id",
  );
  return rows as { id: number; userId: number }[];
}
