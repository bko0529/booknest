export const FREE_SHIPPING_AMOUNT = 20_000;
const BOOKNEST_SHIPPING_FEE = 2_500;

export type ShippingItem = { price: number; quantity: number; shippingFee: number | null };

export const sumAmount = (items: Pick<ShippingItem, "price" | "quantity">[]): number =>
  items.reduce((sum, item) => sum + item.price * item.quantity, 0);

// 보내는 사람별로 묶는다. 북네스트(null)가 맨 앞에 온다.
export function bundleBySeller<T extends { sellerId: number | null }>(items: T[]): [number | null, T[]][] {
  const bundles = new Map<number | null, T[]>([[null, []]]);
  for (const item of items) bundles.set(item.sellerId, [...(bundles.get(item.sellerId) ?? []), item]);
  return [...bundles].filter(([, bundle]) => bundle.length > 0);
}

// 한 사람이 보내는 상품 묶음의 배송비 (FR-OR-03). sellerId가 null이면 북네스트가 보낸다.
export function calculateShippingFee(sellerId: number | null, items: ShippingItem[]): number {
  if (items.length === 0) return 0;
  if (sellerId === null) return sumAmount(items) >= FREE_SHIPPING_AMOUNT ? 0 : BOOKNEST_SHIPPING_FEE;
  // 판매자가 상품마다 배송비를 다르게 등록했으면 가장 큰 금액을 한 번만 받는다.
  return Math.max(...items.map((item) => item.shippingFee ?? 0));
}
