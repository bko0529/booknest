import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Card, won } from "@/components/book-card";
import { BundleDiscountNote } from "@/components/bundle-discount-note";
import { Pagination } from "@/components/pagination";
import { getSeller } from "@/lib/api";
import { grades } from "@/lib/labels";

type Props = PageProps<"/sellers/[id]">;

async function loadSeller({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const [{ id }, { page }] = await Promise.all([params, searchParams]);
  return getSeller(id, typeof page === "string" ? page : "1");
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const seller = await loadSeller(props);
  if (!seller) return { title: "판매자 | 북네스트", robots: { index: false } };
  return { title: `${seller.nickname}님의 책 | 북네스트` };
}

export default function SellerPage({ params, searchParams }: Props) {
  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <Seller params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Seller(props: Pick<Props, "params" | "searchParams">) {
  const seller = await loadSeller(props);
  if (!seller) {
    return (
      <>
        <h1 className="mb-4 text-2xl font-bold">판매자를 찾을 수 없습니다.</h1>
        <Link href="/books" className="underline">
          도서 검색으로
        </Link>
      </>
    );
  }
  const { id, products, total, page, pageSize } = seller;
  return (
    <>
      <h1 className="text-2xl font-bold break-words">{seller.nickname}님의 책</h1>
      <p className="mt-2">{seller.rating === null ? "아직 판매자 평점이 없습니다." : `판매자 평점 ${seller.rating.toFixed(1)} / 5`}</p>
      <div className="mt-4 mb-8 space-y-1 rounded-md bg-green-50 p-4 text-sm break-keep">
        <p>이 판매자의 책을 함께 구매하면 배송비를 한 번만 받습니다.</p>
        {seller.bundleDiscount !== null && <BundleDiscountNote amount={seller.bundleDiscount} />}
      </div>
      <h2 className="mb-4 text-lg font-bold">판매 중인 책 {total.toLocaleString("ko-KR")}권</h2>
      {products.length === 0 ? (
        <p>{total === 0 ? "지금 판매 중인 책이 없습니다." : "이 페이지에는 책이 없습니다."}</p>
      ) : (
        <ul className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-4">
          {products.map((product) => (
            <Card key={product.id} bookId={product.bookId} title={product.title} coverUrl={product.coverUrl}>
              <p className="text-neutral-600">등급 {grades[product.grade]}</p>
              <p className="font-bold">{won(product.price)}</p>
              <p className="text-neutral-600">{product.shippingFee > 0 ? `배송비 ${won(product.shippingFee)}` : "무료 배송"}</p>
            </Card>
          ))}
        </ul>
      )}
      <Pagination page={page} pageSize={pageSize} total={total} href={(value) => `/sellers/${id}?page=${value}`} />
    </>
  );
}
