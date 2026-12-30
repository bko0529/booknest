import { describe, expect, it } from "vitest";
import { calculateBundleDiscount } from "../src/modules/bundle-discounts/bundle-discount.ts";
import { bundleBySeller, calculateShippingFee, sumAmount } from "../src/modules/cart/shipping-fee.ts";
import { findCheapest, type Offer } from "../src/modules/cart-combinations/combination.ts";

let id = 0;
const offer = (bookId: number, sellerId: number | null, price: number, shippingFee = 0, bundleDiscount: number | null = null): Offer => ({
  productId: ++id, bookId, sellerId, price, shippingFee: sellerId === null ? null : shippingFee, bundleDiscount,
});

// 장바구니와 같은 규칙으로 [총 금액, 배송 수]를 구한다.
function total(items: Offer[]): [number, number] {
  const groups = bundleBySeller(items.map((item) => ({ ...item, quantity: 1 })));
  const cost = groups.reduce(
    (sum, [sellerId, bundle]) =>
      sum + sumAmount(bundle) - calculateBundleDiscount(bundle[0]!.bundleDiscount, bundle) + calculateShippingFee(sellerId, bundle),
    0,
  );
  return [cost, groups.length];
}

// 모든 경우를 하나씩 비교한 답
function bruteForce(offers: Offer[]): [number, number] {
  const books = [...new Set(offers.map((item) => item.bookId))];
  let best: [number, number] = [Infinity, Infinity];
  const choose = (index: number, items: Offer[]) => {
    if (index === books.length) {
      const now = total(items);
      if (now[0] < best[0] || (now[0] === best[0] && now[1] < best[1])) best = now;
      return;
    }
    for (const item of offers) if (item.bookId === books[index]) choose(index + 1, [...items, item]);
  };
  choose(0, []);
  return best;
}

// 실행할 때마다 같은 값이 나오는 무작위 수
function random(seed: number) {
  let state = seed;
  return (max: number) => {
    state = (Math.imul(state, 1_103_515_245) + 12_345) & 0x7fffffff;
    return Math.floor((state / 0x80000000) * max);
  };
}

describe("제일 싼 조합 계산 (FR-OR-11)", () => {
  it("책마다 가장 싼 상품보다 배송비를 합친 금액이 적은 조합을 찾는다 (기술 정의서 7.6의 예)", () => {
    const offers = [offer(1, 1, 5500, 2500), offer(2, 2, 5000, 3000), offer(1, 3, 6000, 2500), offer(2, 3, 5500, 2500)];
    const found = findCheapest(offers);
    expect(found.map((item) => item.sellerId)).toEqual([3, 3]);
    expect(total(found)).toEqual([14_000, 1]);
  });

  it("북네스트 상품은 20,000원을 채워 배송비를 없애는 편이 싸면 더 비싼 상품을 고른다", () => {
    const pick = (second: number) => total(findCheapest([offer(1, null, 8000), offer(1, null, second), offer(2, null, 11_900)]));
    expect(pick(8099)).toEqual([22_400, 1]); // 19,999원이면 배송비가 붙는다.
    expect(pick(8100)).toEqual([20_000, 1]);
  });

  it("묶음 할인을 받으려고 더 비싼 상품을 고르는 편이 싸면 그렇게 한다", () => {
    const pick = (second: number) =>
      total(findCheapest([offer(1, 1, 2000, 0, 5000), offer(1, 1, second, 0, 5000), offer(2, 1, 3000, 0, 5000)]));
    expect(pick(2000)).toEqual([5000, 1]); // 상품 금액이 할인 금액과 같으면 할인하지 않는다.
    expect(pick(2100)).toEqual([100, 1]);
  });

  it("같은 판매자의 상품은 배송비가 싼 것끼리 묶는 경우도 비교한다", () => {
    const offers = [offer(1, 1, 5000, 4000), offer(1, 1, 6000, 0), offer(2, 1, 5000, 0)];
    expect(total(findCheapest(offers))).toEqual([11_000, 1]);
  });

  it("총 금액이 같으면 배송 수가 적은 조합을 고른다", () => {
    const offers = [offer(1, 1, 5000), offer(2, 2, 5000), offer(1, 3, 5000), offer(2, 3, 5000)];
    expect(total(findCheapest(offers))).toEqual([10_000, 1]);
  });

  it("모든 경우를 비교한 답과 무작위 3,000건에서 같다", () => {
    const next = random(20_261_230);
    for (let round = 0; round < 3000; round++) {
      const books = 2 + next(4);
      const sellers = 1 + next(4);
      const discounts = Array.from({ length: sellers }, () => (next(2) ? (1 + next(80)) * 100 : null));
      const offers: Offer[] = [];
      for (let bookId = 1; bookId <= books; bookId++) {
        for (let count = 1 + next(4); count > 0; count--) {
          const seller = next(sellers + 1);
          const price = (10 + next(110)) * 100;
          offers.push(seller === 0 ? offer(bookId, null, price) : offer(bookId, seller, price, next(9) * 500, discounts[seller - 1]!));
        }
      }
      const found = findCheapest(offers);
      expect(found.map((item) => item.bookId).sort()).toEqual(Array.from({ length: books }, (_, index) => index + 1));
      expect(total(found), `${round}번째 ${JSON.stringify(offers)}`).toEqual(bruteForce(offers));
    }
  });

  it("책 10권과 판매자 300명도 1초 안에 찾는다", () => {
    const next = random(7);
    const offers: Offer[] = [];
    for (let bookId = 1; bookId <= 10; bookId++) {
      for (let count = 0; count < 20; count++) offers.push(offer(bookId, null, 3000 + next(9000)));
      for (let seller = 1; seller <= 300; seller++) {
        if (next(3) > 0) offers.push(offer(bookId, seller, (30 + next(90)) * 100, next(9) * 500, seller % 2 ? 3000 : null));
      }
    }
    const start = performance.now();
    expect(findCheapest(offers)).toHaveLength(10);
    expect(performance.now() - start).toBeLessThan(1000);
  });
});
