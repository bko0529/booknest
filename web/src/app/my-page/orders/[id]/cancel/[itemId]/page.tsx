import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { won } from "@/components/book-card";
import { Lines } from "@/components/lines";
import { getCancelPreview } from "@/lib/api";
import { CancelButton } from "./cancel-button";

export const metadata: Metadata = { title: "구매 취소 | 북네스트" };

type Props = PageProps<"/my-page/orders/[id]/cancel/[itemId]">;

export default function CancelPage({ params }: Props) {
  return (
    <main className="mx-auto max-w-lg px-6 py-12">
      <h1 className="mb-8 text-2xl font-bold">구매 취소</h1>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <Preview params={params} />
      </Suspense>
    </main>
  );
}

async function Preview({ params }: { params: Props["params"] }) {
  const { id, itemId } = await params;
  const preview = await getCancelPreview(itemId, `/my-page/orders/${id}/cancel/${itemId}`);
  if (!preview) notFound();
  if ("reason" in preview) {
    return (
      <>
        <p>{preview.reason}</p>
        <Link href={`/my-page/orders/${id}`} className="mt-6 inline-block text-green-700 underline">
          주문 상세로 돌아가기
        </Link>
      </>
    );
  }
  const { orderId, title, quantity, itemsAmount, shippingRefund, shippingDeduction, refundPoint, refundAmount } = preview;
  return (
    <>
      <p className="font-medium break-words">{title}</p>
      <p className="mt-1 text-sm text-neutral-600">
        {quantity}개{quantity > 1 && " (수량 전체를 함께 취소합니다)"}
      </p>
      <section className="mt-8">
        <h2 className="mb-3 text-lg font-bold">환불 금액</h2>
        <Lines
          rows={[
            ["상품 금액", won(itemsAmount)],
            ...(shippingRefund > 0 ? ([["돌려받을 배송비", `+${won(shippingRefund)}`]] satisfies [string, string][]) : []),
            ["뺄 배송비", shippingDeduction > 0 ? `-${won(shippingDeduction)}` : won(0)],
            ["적립금으로 돌려받을 금액", won(refundPoint)],
          ]}
        />
        <p className="mt-4 flex justify-between gap-4 border-t border-neutral-200 pt-4 font-bold">
          <span>결제 수단으로 환불</span>
          <span>{won(refundAmount)}</span>
        </p>
        {shippingDeduction > 0 && (
          <p className="mt-3 text-sm break-keep text-neutral-600">
            남은 상품이 20,000원 미만이 되어 무료였던 배송비를 뺍니다.
          </p>
        )}
      </section>
      <CancelButton orderId={orderId} itemId={itemId} />
    </>
  );
}
