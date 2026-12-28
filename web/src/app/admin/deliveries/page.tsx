import type { Metadata } from "next";
import { Suspense } from "react";
import { DeliveryList } from "@/components/delivery-list";
import { Pagination } from "@/components/pagination";
import { getCarriers, getWaitingDeliveries, requireAdmin } from "@/lib/api";

export const metadata: Metadata = { title: "발송 관리 | 북네스트" };

type Props = PageProps<"/admin/deliveries">;

export default function DeliveriesPage({ searchParams }: Props) {
  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <h1 className="mb-8 text-2xl font-bold">발송 관리</h1>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <Deliveries searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Deliveries({ searchParams }: { searchParams: Props["searchParams"] }) {
  await requireAdmin();
  const params = await searchParams;
  const requested = typeof params.page === "string" ? params.page : "1";
  const [{ deliveries, total, page, pageSize }, carriers] = await Promise.all([
    getWaitingDeliveries(requested),
    getCarriers(),
  ]);
  return (
    <>
      <p className="mb-4 text-sm text-neutral-600">발송할 주문 {total.toLocaleString("ko-KR")}건 (먼저 주문한 순서)</p>
      <DeliveryList deliveries={deliveries} carriers={carriers} apiPath="/api/admin/deliveries" />
      {deliveries.length === 0 && (
        <p className="py-8 text-neutral-600">
          {total > 0 ? "이 페이지에는 주문이 없습니다." : "발송할 주문이 없습니다."}
        </p>
      )}
      <Pagination page={page} pageSize={pageSize} total={total} href={(value) => `/admin/deliveries?page=${value}`} />
    </>
  );
}
