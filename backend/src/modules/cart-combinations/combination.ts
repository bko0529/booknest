import { calculateBundleDiscount } from "../bundle-discounts/bundle-discount.ts";
import { calculateShippingFee, FREE_SHIPPING_AMOUNT, sumAmount } from "../cart/shipping-fee.ts";

export type Offer = {
  productId: number;
  bookId: number;
  sellerId: number | null;
  price: number;
  shippingFee: number | null;
  bundleDiscount: number | null;
};
type Line<T> = T & { quantity: number };

// 한 판매자에게 사는 묶음 하나. cost는 상품 금액 - 묶음 할인 + 배송비이다.
type Bundle<T> = { cost: number; items: Line<T>[] };
// 지금까지 고른 조합. 금액이 같으면 배송 수가 적은 쪽이 낫다.
type Plan<T> = { cost: number; deliveries: number; items: Line<T>[] };

const isBetter = <T>(a: Plan<T>, b: Plan<T> | undefined) =>
  !b || a.cost < b.cost || (a.cost === b.cost && a.deliveries < b.deliveries);

function groupBy<T, K>(items: T[], keyOf: (item: T) => K): Map<K, T[]> {
  const groups = new Map<K, T[]>();
  for (const item of items) {
    const group = groups.get(keyOf(item));
    if (group) group.push(item);
    else groups.set(keyOf(item), [item]);
  }
  return groups;
}

// 상품 금액이 이 값 이상이면 배송비가 없어지거나 묶음 할인이 붙는다. 그래서 더 비싼 상품을 골라야 전체가 싸질 수 있다.
const benefitFrom = ({ sellerId, bundleDiscount }: Offer) =>
  sellerId === null ? FREE_SHIPPING_AMOUNT : bundleDiscount === null ? 0 : bundleDiscount + 1;

// 한 판매자에게 살 수 있는 도서 묶음마다 가장 싼 묶음을 찾는다. 도서 묶음은 이진수로 나타낸다. 예: 첫째와 셋째 도서 = 0b101
function findBundles<T extends Offer>(offers: T[], bitOf: Map<number, number>): Map<number, Bundle<T>> {
  const { sellerId, bundleDiscount } = offers[0]!;
  const threshold = benefitFrom(offers[0]!);
  const best = new Map<number, Bundle<T>>();
  // 회원의 배송비는 가장 큰 금액을 한 번만 받는다. 그래서 배송비가 이 금액 이하인 상품만으로 묶는 경우를 하나씩 본다.
  const feeLimits = sellerId === null ? [0] : [...new Set(offers.map((offer) => offer.shippingFee ?? 0))];
  for (const limit of feeLimits) {
    const usable = offers.filter((offer) => (offer.shippingFee ?? 0) <= limit);
    // 도서 묶음마다 "상품 금액 합계 → 고른 상품". 기준 금액보다 적은 합계는 모두, 기준 이상은 가장 적은 것 하나만 남긴다.
    let sums = new Map<number, Map<number, Line<T>[]>>([[0, new Map([[0, []]])]]);
    for (const [bookId, choices] of groupBy(usable, (offer) => offer.bookId)) {
      const next = new Map(sums);
      for (const [mask, before] of sums) {
        const found = new Map<number, Line<T>[]>();
        let over: { sum: number; items: Line<T>[] } | undefined;
        for (const [sum, items] of before) {
          for (const choice of choices) {
            const added = sum + choice.price;
            if (added < threshold) {
              if (!found.has(added)) found.set(added, [...items, { ...choice, quantity: 1 }]);
            } else if (!over || added < over.sum) {
              over = { sum: added, items: [...items, { ...choice, quantity: 1 }] };
            }
          }
        }
        if (over) found.set(over.sum, over.items);
        next.set(mask | bitOf.get(bookId)!, found);
      }
      sums = next;
    }
    for (const [mask, found] of sums) {
      if (mask === 0) continue;
      for (const items of found.values()) {
        const cost = sumAmount(items) - calculateBundleDiscount(bundleDiscount, items) + calculateShippingFee(sellerId, items);
        if (cost < (best.get(mask)?.cost ?? Infinity)) best.set(mask, { cost, items });
      }
    }
  }
  return best;
}

// 도서마다 상품을 하나씩 골라, 상품 금액에서 묶음 할인을 빼고 배송비를 더한 금액이 가장 적은 조합을 찾는다 (FR-OR-11).
// 판매자를 한 명씩 보면서 도서 묶음마다 지금까지 찾은 가장 싼 조합을 기록한다. 도서마다 상품이 하나 이상 있어야 한다.
export function findCheapest<T extends Offer>(offers: T[]): Line<T>[] {
  const books = [...new Set(offers.map((offer) => offer.bookId))];
  const bitOf = new Map(books.map((bookId, index) => [bookId, 1 << index]));
  const sellers: Map<number, Bundle<T>>[] = [];
  // 고른 도서 중 한 가지만 파는 판매자는, 그 도서를 가장 싸게 파는 한 명만 보면 된다.
  const singles = new Map<number, Bundle<T>>();
  for (const owned of groupBy(offers, (offer) => offer.sellerId).values()) {
    const bundles = findBundles(owned, bitOf);
    if (bundles.size > 1) {
      sellers.push(bundles);
      continue;
    }
    for (const [mask, bundle] of bundles) {
      if (bundle.cost < (singles.get(mask)?.cost ?? Infinity)) singles.set(mask, bundle);
    }
  }
  for (const [mask, bundle] of singles) sellers.push(new Map([[mask, bundle]]));

  let plans: (Plan<T> | undefined)[] = [{ cost: 0, deliveries: 0, items: [] }];
  const all = (1 << books.length) - 1;
  for (const bundles of sellers) {
    const next = plans.slice();
    for (const [mask, bundle] of bundles) {
      // 이 묶음에 든 도서를 뺀 나머지 도서의 모든 조합에 이 묶음을 더해 본다.
      const others = all & ~mask;
      for (let rest = others; ; rest = (rest - 1) & others) {
        const before = plans[rest];
        if (before) {
          const plan = {
            cost: before.cost + bundle.cost,
            deliveries: before.deliveries + 1,
            items: before.items,
          };
          if (isBetter(plan, next[rest | mask])) next[rest | mask] = { ...plan, items: [...before.items, ...bundle.items] };
        }
        if (rest === 0) break;
      }
    }
    plans = next;
  }
  return plans[all]?.items ?? [];
}
