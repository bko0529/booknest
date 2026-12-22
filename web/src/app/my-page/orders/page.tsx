import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { won } from "@/components/book-card";
import { Pagination } from "@/components/pagination";
import { getOrders } from "@/lib/api";
import { formatDate } from "@/lib/format-date";
import { OrderedItemRow } from "./ordered-item";

export const metadata: Metadata = { title: "주문 내역 | 북네스트" };

type Props = PageProps<"/my-page/orders">;

export default function OrdersPage({ searchParams }: Props) {
  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <h1 className="mb-8 text-2xl font-bold">주문 내역</h1>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <Orders searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Orders({ searchParams }: { searchParams: Props["searchParams"] }) {
  const params = await searchParams;
  const requested = typeof params.page === "string" ? params.page : "1";
  const { orders, total, page, pageSize } = await getOrders(requested, "/my-page/orders");
  if (total === 0) {
    return (
      <p>
        주문한 내역이 없습니다.{" "}
        <Link href="/books" className="text-green-700 underline">
          도서 검색하기
        </Link>
      </p>
    );
  }
  return (
    <>
      {orders.length === 0 && <p>이 페이지에는 주문이 없습니다.</p>}
      <ol className="space-y-8">
        {orders.map((order) => (
          <li key={order.id} className="rounded-md border border-neutral-300 p-5">
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
              <div>
                <h2 className="font-bold">{formatDate(order.orderedAt)}</h2>
                <p className="text-sm break-all text-neutral-600">주문번호 {order.orderNo}</p>
              </div>
              <Link
                href={`/my-page/orders/${order.id}`}
                aria-label={`주문번호 ${order.orderNo} 상세 보기`}
                className="text-sm font-medium text-green-700 underline"
              >
                상세 보기
              </Link>
            </div>
            <ul className="my-3 divide-y divide-neutral-200 border-y border-neutral-200">
              {order.items.map((item) => (
                <OrderedItemRow key={item.id} item={item} />
              ))}
            </ul>
            <p className="text-right">
              결제 금액 <span className="font-bold">{won(order.payAmount)}</span>
            </p>
          </li>
        ))}
      </ol>
      <Pagination page={page} pageSize={pageSize} total={total} href={(value) => `/my-page/orders?page=${value}`} />
    </>
  );
}
