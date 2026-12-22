import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { type ReactNode, Suspense } from "react";
import { won } from "@/components/book-card";
import { getOrder } from "@/lib/api";
import { formatDate } from "@/lib/format-date";
import { formatPhone } from "@/lib/format-phone";
import { OrderedItemRow } from "../ordered-item";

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
                {won(group.shippingFee)})
              </h3>
              {group.trackingNo && (
                <p className="mb-2 text-sm">
                  송장번호 {group.carrier} {group.trackingNo}
                </p>
              )}
              <ul className="divide-y divide-neutral-200 border-y border-neutral-200">
                {group.items.map((item) => (
                  <OrderedItemRow key={item.id} item={item} />
                ))}
              </ul>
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
            ["배송비", won(order.shippingFee)],
            ["적립금 사용", order.pointUsed > 0 ? `-${won(order.pointUsed)}` : won(0)],
            ["결제 금액", won(order.payAmount)],
            ["결제 수단", order.paymentMethod],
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

const Lines = ({ rows }: { rows: [string, string][] }) => (
  <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
    {rows.map(([label, value]) => (
      <div key={label} className="contents">
        <dt className="text-neutral-600">{label}</dt>
        <dd className="min-w-0 break-words">{value}</dd>
      </div>
    ))}
  </dl>
);
