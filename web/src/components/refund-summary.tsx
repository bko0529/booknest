import type { ReactNode } from "react";
import type { Refund } from "@/lib/api";
import { won } from "./book-card";
import { Lines } from "./lines";

// 취소하거나 반품하기 전에 돌려받을 금액을 나눠서 보여준다. children에는 할인이나 배송비를 빼는 이유를 넣는다.
export function RefundSummary({ refund, children }: { refund: Refund; children?: ReactNode }) {
  const { itemsAmount, discountDeduction, shippingRefund, shippingDeduction, refundPoint, refundAmount } = refund;
  return (
    <section className="mt-8">
      <h2 className="mb-3 text-lg font-bold">환불 금액</h2>
      <Lines
        rows={[
          ["상품 금액", won(itemsAmount)],
          ...(discountDeduction > 0 ? ([["뺄 묶음 할인", `-${won(discountDeduction)}`]] satisfies [string, string][]) : []),
          ...(shippingRefund > 0 ? ([["돌려받을 배송비", `+${won(shippingRefund)}`]] satisfies [string, string][]) : []),
          ["뺄 배송비", shippingDeduction > 0 ? `-${won(shippingDeduction)}` : won(0)],
          ["적립금으로 돌려받을 금액", won(refundPoint)],
        ]}
      />
      <p className="mt-4 flex justify-between gap-4 border-t border-neutral-200 pt-4 font-bold">
        <span>결제 수단으로 환불</span>
        <span>{won(refundAmount)}</span>
      </p>
      {children && <p className="mt-3 text-sm break-keep text-neutral-600">{children}</p>}
    </section>
  );
}
