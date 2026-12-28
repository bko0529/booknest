import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { DeliveryList } from "@/components/delivery-list";
import { Pagination } from "@/components/pagination";
import { getCarriers, getMyDeliveries } from "@/lib/api";

export const metadata: Metadata = { title: "발송할 주문 | 북네스트" };

type Props = PageProps<"/my-shop/orders">;

export default function MyShopOrdersPage({ searchParams }: Props) {
  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <Link href="/my-shop" className="text-sm font-medium text-green-700 underline">
        내 상점
      </Link>
      <h1 className="mt-2 mb-2 text-2xl font-bold">발송할 주문</h1>
      <p className="mb-8 text-sm break-keep text-neutral-600">
        주문일로부터 영업일 3일 안에 발송해 주세요. 기한이 지나면 주문이 자동으로 취소되고 미발송 경고를 받습니다. 경고가
        3회 쌓이면 30일 동안 새로 판매 등록할 수 없습니다.
      </p>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <Orders searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Orders({ searchParams }: { searchParams: Props["searchParams"] }) {
  const params = await searchParams;
  const requested = typeof params.page === "string" ? params.page : "1";
  const [{ deliveries, total, page, pageSize }, carriers] = await Promise.all([
    getMyDeliveries(requested, "/my-shop/orders"),
    getCarriers(),
  ]);
  return (
    <>
      <p className="mb-4 text-sm text-neutral-600">
        발송할 주문 {total.toLocaleString("ko-KR")}건 (기한이 먼저인 순서)
      </p>
      <DeliveryList deliveries={deliveries} carriers={carriers} apiPath="/api/deliveries" />
      {deliveries.length === 0 && (
        <p className="py-8 text-neutral-600">
          {total > 0 ? "이 페이지에는 주문이 없습니다." : "발송할 주문이 없습니다."}
        </p>
      )}
      <Pagination page={page} pageSize={pageSize} total={total} href={(value) => `/my-shop/orders?page=${value}`} />
    </>
  );
}
