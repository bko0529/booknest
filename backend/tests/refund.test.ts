import { describe, expect, it } from "vitest";
import { calculateCancelRefund } from "../src/modules/orders/refund.ts";

const item = (price: number, pointUsed = 0, quantity = 1) => ({ price, pointUsed, quantity });
const booknest = (target: ReturnType<typeof item>, remaining: ReturnType<typeof item>[], shippingFee = 0, refundable = 1e9) =>
  calculateCancelRefund(target, { sellerId: null, remaining, shippingFee, refundable });

describe("취소 환불 금액 (FR-PO-09)", () => {
  it("기술 정의서 예: 무료 배송이 풀리면 배송비 2,500원을 뺀다", () => {
    expect(booknest(item(16200, 1291), [item(8900, 709)])).toEqual({
      itemsAmount: 16200, shippingRefund: 0, shippingDeduction: 2500, refundPoint: 1291, refundAmount: 12409,
      shippingFee: 2500,
    });
  });

  it("남은 상품이 20,000원이면 무료 배송을 유지하고, 19,999원이면 배송비를 뺀다", () => {
    expect(booknest(item(5000), [item(20000)])).toMatchObject({ shippingDeduction: 0, refundAmount: 5000 });
    expect(booknest(item(5000), [item(19999)])).toMatchObject({ shippingDeduction: 2500, refundAmount: 2500 });
    expect(booknest(item(5000), [item(10000, 0, 2)])).toMatchObject({ shippingDeduction: 0 });
  });

  it("이미 배송비를 냈으면 일부를 취소해도 다시 빼지 않고, 모두 취소하면 돌려준다", () => {
    expect(booknest(item(8000), [item(3000)], 2500)).toMatchObject({
      shippingRefund: 0, shippingDeduction: 0, refundAmount: 8000, shippingFee: 2500,
    });
    expect(booknest(item(8000, 1000), [], 2500)).toMatchObject({
      shippingRefund: 2500, shippingDeduction: 0, refundPoint: 1000, refundAmount: 9500, shippingFee: 0,
    });
  });

  it("같은 책을 여러 권 샀으면 수량 전체를 계산한다", () => {
    expect(booknest(item(8000, 500, 3), [])).toMatchObject({ itemsAmount: 24000, refundPoint: 500, refundAmount: 23500 });
  });

  it("뺄 배송비가 결제한 금액보다 크면 모자란 금액을 적립금에서 뺀다", () => {
    // 결제한 금액 2,000원, 적립금 1,000원
    expect(booknest(item(3000, 1000), [item(18000)])).toMatchObject({ refundAmount: 0, refundPoint: 500 });
    // 결제한 금액이 뺄 배송비와 같거나 1원 차이 날 때
    expect(booknest(item(3500, 1000), [item(18000)])).toMatchObject({ refundAmount: 0, refundPoint: 1000 });
    expect(booknest(item(3501, 1000), [item(18000)])).toMatchObject({ refundAmount: 1, refundPoint: 1000 });
    expect(booknest(item(3499, 1000), [item(18000)])).toMatchObject({ refundAmount: 0, refundPoint: 999 });
  });

  it("뺄 배송비가 상품 금액보다 커도 더 청구하지 않고, 실제로 받은 만큼만 배송비로 남긴다", () => {
    expect(booknest(item(1000, 100), [item(19500)])).toEqual({
      itemsAmount: 1000, shippingRefund: 0, shippingDeduction: 1000, refundPoint: 0, refundAmount: 0, shippingFee: 1000,
    });
  });

  it("결제한 금액보다 많이 돌려줄 수 없으면 나머지를 적립금으로 돌려준다", () => {
    expect(booknest(item(19500, 19500), [], 1000, 0)).toMatchObject({ refundAmount: 0, refundPoint: 20500 });
  });

  it("회원 중고는 일부만 취소하면 배송비가 그대로이고, 모두 취소하면 돌려준다", () => {
    const member = { sellerId: 7, shippingFee: 3000, refundable: 1e9 };
    expect(calculateCancelRefund(item(9000), { ...member, remaining: [item(100)] })).toMatchObject({
      shippingRefund: 0, shippingDeduction: 0, refundAmount: 9000, shippingFee: 3000,
    });
    expect(calculateCancelRefund(item(9000), { ...member, remaining: [] })).toMatchObject({
      shippingRefund: 3000, refundAmount: 12000, shippingFee: 0,
    });
  });
});
