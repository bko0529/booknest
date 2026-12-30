import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { type ReactNode, Suspense } from "react";
import { won } from "@/components/book-card";
import { Lines } from "@/components/lines";
import { OwnerNote } from "@/components/owner-note";
import { getOrder } from "@/lib/api";
import { formatDate } from "@/lib/format-date";
import { formatPhone } from "@/lib/format-phone";
import { returnStatuses } from "@/lib/labels";
import { OrderedItemRow } from "../ordered-item";
import { ConfirmButton } from "./confirm-button";
import { SellerRatingForm } from "./seller-rating-form";

export const metadata: Metadata = { title: "주문 상세 | 북네스트" };

type Props = PageProps<"/my-page/orders/[id]">;

export default function OrderPage({ params }: Props) {
  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <h1 className="mb-8 text-2xl font-bold">주문 상세</h1>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <Order params={params} />
      </Suspense>
    </main>
  );
}

async function Order({ params }: { params: Props["params"] }) {
  const { id } = await params;
  const order = await getOrder(id, `/my-page/orders/${id}`);
  if (!order) notFound();
  const canceled = order.groups.flatMap((group) => group.items).filter((item) => item.refundAmount !== null);
  const refundAmount = canceled.reduce((sum, item) => sum + (item.refundAmount ?? 0), 0);
  const refundPoint = canceled.reduce((sum, item) => sum + (item.refundPoint ?? 0), 0);
  return (
    <div className="space-y-10">
      <Section title="주문 정보">
        <Lines
          rows={[
            ["주문일", formatDate(order.orderedAt)],
            ["주문번호", order.orderNo],
          ]}
        />
      </Section>
      <Section title="주문 상품">
        <div className="space-y-6">
          {order.groups.map((group) => (
            <div key={group.sellerId ?? "booknest"}>
              <h3 className="mb-2 text-sm font-medium break-words">
                {group.sellerId === null ? "북네스트 배송" : `${group.sellerNickname}님 배송`} (배송비{" "}
                {won(group.shippingFee)}
                {group.discountAmount > 0 && `, 묶음 할인 -${won(group.discountAmount)}`})
              </h3>
              {group.trackingNo && (
                <p className="mb-2 text-sm">
                  송장번호 {group.carrier} {group.trackingNo}
                </p>
              )}
              <ul className="divide-y divide-neutral-200 border-y border-neutral-200">
                {group.items.map((item) => (
                  <OrderedItemRow key={item.id} item={item}>
                    {item.ownerNote && <OwnerNote>{item.ownerNote}</OwnerNote>}
                    {item.refundAmount !== null && (
                      <p className="break-keep text-neutral-600">
                        환불 {won(item.refundAmount)}, 돌려받은 적립금 {won(item.refundPoint ?? 0)}
                      </p>
                    )}
                    {item.returnStatus && (
                      <p className="break-words text-neutral-600">
                        반품 처리 상태: {returnStatuses[item.returnStatus]}
                        {item.rejectReason && ` (사유: ${item.rejectReason})`}
                      </p>
                    )}
                    {item.status === "CONFIRMED" && item.earnedPoint > 0 && (
                      <p className="text-neutral-600">받은 적립금 {won(item.earnedPoint)}</p>
                    )}
                    {item.status === "CONFIRMED" && (
                      <Link
                        href={`/books/${item.bookId}#reviews`}
                        aria-label={`${item.title} 리뷰`}
                        className="mt-1 inline-block underline"
                      >
                        리뷰
                      </Link>
                    )}
                    {item.canConfirm && (
                      <ConfirmButton itemId={item.id} title={item.title} earnedPoint={item.earnedPoint} />
                    )}
                    {item.canReturn && (
                      <Link
                        href={`/my-page/orders/${order.id}/return/${item.id}`}
                        aria-label={`${item.title} 반품 요청`}
                        className="mt-1 inline-block underline"
                      >
                        반품 요청
                      </Link>
                    )}
                    {item.canDispute && (
                      <Link
                        href={`/my-page/orders/${order.id}/dispute/${item.id}`}
                        aria-label={`${item.title} 분쟁 신고`}
                        className="mt-1 inline-block underline"
                      >
                        분쟁 신고
                      </Link>
                    )}
                    {item.disputeId !== null && (
                      <Link
                        href={`/disputes/${item.disputeId}`}
                        aria-label={`${item.title} 분쟁 내용 보기`}
                        className="mt-1 mr-3 inline-block underline"
                      >
                        분쟁 내용 보기
                      </Link>
                    )}
                    {(item.status === "READY" || item.status === "PREPARING") && (
                      <Link
                        href={`/my-page/orders/${order.id}/cancel/${item.id}`}
                        aria-label={`${item.title} 구매 취소`}
                        className="mt-1 inline-block underline"
                      >
                        구매 취소
                      </Link>
                    )}
                  </OrderedItemRow>
                ))}
              </ul>
              {group.sellerRating !== null && (
                <p className="mt-3 text-sm">
                  판매자 평점{" "}
                  <span aria-hidden="true" className="text-green-700">
                    {"★".repeat(group.sellerRating)}
                    {"☆".repeat(5 - group.sellerRating)}
                  </span>{" "}
                  {group.sellerRating}점을 남겼습니다.
                </p>
              )}
              {group.canRateSeller && group.sellerId !== null && (
                <SellerRatingForm orderId={order.id} sellerId={group.sellerId} nickname={group.sellerNickname ?? ""} />
              )}
            </div>
          ))}
        </div>
      </Section>
      <Section title="배송지">
        <Lines
          rows={[
            ["수령인", order.recipient],
            ["연락처", formatPhone(order.phone)],
            ["주소", `(${order.zipcode}) ${order.address}`],
            ["배송 요청사항", order.deliveryMessage ?? "없음"],
          ]}
        />
      </Section>
      <Section title="결제 정보">
        <Lines
          rows={[
            ["상품 금액", won(order.itemsAmount)],
            ...(order.discountAmount > 0
              ? ([["묶음 할인", `-${won(order.discountAmount)}`]] satisfies [string, string][])
              : []),
            ["배송비", won(order.shippingFee)],
            ["적립금 사용", order.pointUsed > 0 ? `-${won(order.pointUsed)}` : won(0)],
            ["결제 금액", won(order.payAmount)],
            ["결제 수단", order.paymentMethod],
            ...(canceled.length > 0
              ? ([
                  ["환불한 금액", won(refundAmount)],
                  ["돌려받은 적립금", won(refundPoint)],
                ] satisfies [string, string][])
              : []),
          ]}
        />
      </Section>
      <Link href="/my-page/orders" className="inline-block text-green-700 underline">
        주문 내역으로 돌아가기
      </Link>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-3 text-lg font-bold">{title}</h2>
      {children}
    </section>
  );
}
