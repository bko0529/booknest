import type { Metadata } from "next";
import Link from "next/link";
import { type ReactNode, Suspense } from "react";
import { won } from "@/components/book-card";
import { Pagination } from "@/components/pagination";
import { Tab, Tabs } from "@/components/tab";
import { getHiddenProducts, getReportedProducts, type HiddenProduct, type ReportedProduct, requireAdmin } from "@/lib/api";
import { formatDate } from "@/lib/format-date";
import { grades, memberProductStatuses } from "@/lib/labels";

export const metadata: Metadata = { title: "판매 글 신고 | 북네스트" };

type Props = PageProps<"/admin/product-reports">;

export default function ProductReportsPage({ searchParams }: Props) {
  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <h1 className="mb-6 text-2xl font-bold">판매 글 신고</h1>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <Products searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Products({ searchParams }: { searchParams: Props["searchParams"] }) {
  await requireAdmin();
  const params = await searchParams;
  const hidden = params.type === "hidden";
  const page = typeof params.page === "string" ? params.page : "1";
  return (
    <>
      <Tabs label="판매 글 종류">
        <Tab href="/admin/product-reports" selected={!hidden}>
          처리할 신고
        </Tab>
        <Tab href="/admin/product-reports?type=hidden" selected={hidden}>
          숨긴 상품
        </Tab>
      </Tabs>
      {hidden ? <Hidden page={page} /> : <Reported page={page} />}
    </>
  );
}

async function Reported({ page: requested }: { page: string }) {
  const { products, total, page, pageSize } = await getReportedProducts(requested);
  return (
    <>
      <p className="mb-4 text-sm text-neutral-600">상품 {total.toLocaleString("ko-KR")}개 (많이 신고된 상품 먼저)</p>
      <ul className="space-y-4">
        {products.map((product) => (
          <ProductCard key={product.id} product={product} linkText="확인하고 처리하기">
            <p className="font-medium text-red-700">
              신고 {product.reportCount.toLocaleString("ko-KR")}회 ({formatDate(product.firstReportedAt)}부터)
            </p>
          </ProductCard>
        ))}
      </ul>
      {products.length === 0 && <Empty total={total}>처리할 신고가 없습니다.</Empty>}
      <Pagination page={page} pageSize={pageSize} total={total} href={(value) => `/admin/product-reports?page=${value}`} />
    </>
  );
}

async function Hidden({ page: requested }: { page: string }) {
  const { products, total, page, pageSize } = await getHiddenProducts(requested);
  return (
    <>
      <p className="mb-4 text-sm text-neutral-600">상품 {total.toLocaleString("ko-KR")}개 (최근 등록한 상품 먼저)</p>
      <ul className="space-y-4">
        {products.map((product) => (
          <ProductCard key={product.id} product={product} linkText="확인하고 숨김 해제하기">
            <p className="break-words">숨김 사유: {product.hiddenReason}</p>
          </ProductCard>
        ))}
      </ul>
      {products.length === 0 && <Empty total={total}>숨긴 상품이 없습니다.</Empty>}
      <Pagination
        page={page}
        pageSize={pageSize}
        total={total}
        href={(value) => `/admin/product-reports?type=hidden&page=${value}`}
      />
    </>
  );
}

const Empty = ({ total, children }: { total: number; children: string }) => (
  <p className="py-8 text-neutral-600">{total > 0 ? "이 페이지에는 상품이 없습니다." : children}</p>
);

type CardProps = { product: ReportedProduct | HiddenProduct; linkText: string; children: ReactNode };

function ProductCard({ product, linkText, children }: CardProps) {
  return (
    <li className="rounded-md border border-neutral-300 p-5 text-sm">
      <div className="flex flex-wrap justify-between gap-x-4">
        <h2 className="text-base font-bold break-words">{product.title}</h2>
        <p className="font-bold text-green-700">{memberProductStatuses[product.status]}</p>
      </div>
      <p className="mb-3 break-words text-neutral-600">
        등급 {grades[product.grade]} · {won(product.price)} · 판매 {product.sellerNickname}님
      </p>
      {children}
      <Link
        href={`/admin/member-products/${product.id}`}
        aria-label={`${product.title} ${linkText}`}
        className="mt-2 inline-block text-green-700 underline"
      >
        {linkText}
      </Link>
    </li>
  );
}
