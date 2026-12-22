import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { won } from "@/components/book-card";
import { getOrder } from "@/lib/api";

export const metadata: Metadata = { title: "주문 완료 | 북네스트" };

type Props = PageProps<"/checkout/complete">;

export default function CompletePage({ searchParams }: Props) {
  return (
    <main className="mx-auto max-w-xl px-6 py-12">
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <Complete searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Complete({ searchParams }: { searchParams: Props["searchParams"] }) {
  const { order: id } = await searchParams;
  if (typeof id !== "string") notFound();
  const order = await getOrder(id, `/checkout/complete?order=${id}`);
  if (!order) notFound();
  const lines = [
    ["주문번호", order.orderNo],
    ["결제 금액", won(order.payAmount)],
    ["결제 수단", order.paymentMethod],
  ];
  return (
    <>
      <h1 className="mb-8 text-2xl font-bold">주문이 완료되었습니다</h1>
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 rounded-md bg-neutral-100 p-5">
        {lines.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-neutral-600">{label}</dt>
            <dd className="text-right font-medium break-all">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-6 flex gap-4 text-green-700">
        <Link href={`/my-page/orders/${order.id}`} className="underline">
          주문 상세 보기
        </Link>
        <Link href="/" className="underline">
          다른 책 둘러보기
        </Link>
      </p>
    </>
  );
}
