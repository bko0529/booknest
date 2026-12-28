import type { Metadata } from "next";
import { Suspense } from "react";
import { Pagination } from "@/components/pagination";
import { getWaitingItems, requireAdmin } from "@/lib/api";
import { RegisterList } from "./register-list";

export const metadata: Metadata = { title: "직매입 상품 등록 | 북네스트" };

type Props = PageProps<"/admin/buyback-products">;

export default function BuybackProductsPage({ searchParams }: Props) {
  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <h1 className="mb-2 text-2xl font-bold">직매입 상품 등록</h1>
      <p className="mb-6 text-sm break-keep text-neutral-600">
        매입이 확정된 책을 한 권씩 직매입 중고로 등록합니다. 판매가는 판매 중인 새 책보다 낮아야 하고, 판매 중인 새 책이
        없으면 정가보다 낮아야 합니다.
      </p>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <WaitingItems searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function WaitingItems({ searchParams }: { searchParams: Props["searchParams"] }) {
  await requireAdmin();
  const params = await searchParams;
  const { items, total, page, pageSize } = await getWaitingItems(typeof params.page === "string" ? params.page : "1");
  return (
    <>
      <p className="mb-4 text-sm text-neutral-600">등록할 책 {total.toLocaleString("ko-KR")}권</p>
      <RegisterList items={items} />
      {items.length === 0 && (
        <p className="py-8 text-neutral-600">{total > 0 ? "이 페이지에는 책이 없습니다." : "등록할 책이 없습니다."}</p>
      )}
      <Pagination page={page} pageSize={pageSize} total={total} href={(value) => `/admin/buyback-products?page=${value}`} />
    </>
  );
}
