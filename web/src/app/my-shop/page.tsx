import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { won } from "@/components/book-card";
import { BookCover } from "@/components/book-cover";
import { Pagination } from "@/components/pagination";
import { getMyProducts, type ListedProduct } from "@/lib/api";
import { formatDate } from "@/lib/format-date";
import { grades, tradeStatuses } from "@/lib/labels";
import { RemoveProduct } from "./remove-product";

export const metadata: Metadata = { title: "내 상점 | 북네스트" };

type Props = PageProps<"/my-shop">;

export default function MyShopPage({ searchParams }: Props) {
  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">내 상점</h1>
        <Link href="/my-shop/new" className="rounded-md bg-green-700 px-4 py-2 font-medium text-white hover:bg-green-800">
          판매 등록
        </Link>
      </div>
      <p className="mb-8 flex flex-wrap gap-x-4 gap-y-2 font-medium text-green-700">
        <Link href="/my-shop/drafts" className="underline">
          여러 권 판매 준비
        </Link>
        <Link href="/my-shop/orders" className="underline">
          발송할 주문
        </Link>
        <Link href="/my-shop/offers" className="underline">
          받은 가격 제안
        </Link>
        <Link href="/my-shop/bundle-discount" className="underline">
          묶음 할인
        </Link>
        <Link href="/my-shop/sales" className="underline">
          판매 내역
        </Link>
        <Link href="/my-shop/settlements" className="underline">
          정산 내역
        </Link>
      </p>
      <h2 className="mb-2 font-bold">판매 상품</h2>
      <p className="mb-4 text-sm break-keep text-neutral-600">
        판매 중인 상품만 수정하거나 삭제할 수 있습니다. 구매자가 결제를 시작하면 바꿀 수 없습니다.
      </p>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <Products searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Products({ searchParams }: { searchParams: Props["searchParams"] }) {
  const params = await searchParams;
  const requested = typeof params.page === "string" ? params.page : "1";
  const { products, total, page, pageSize } = await getMyProducts(requested, "/my-shop");
  if (total === 0) return <p>등록한 상품이 없습니다. 다 읽은 책을 판매해 보세요.</p>;
  return (
    <>
      {products.length === 0 && <p>이 페이지에는 상품이 없습니다.</p>}
      <ul className="divide-y divide-neutral-200 border-y border-neutral-200">
        {products.map((product) => (
          <ProductRow key={product.id} product={product} />
        ))}
      </ul>
      <Pagination page={page} pageSize={pageSize} total={total} href={(value) => `/my-shop?page=${value}`} />
    </>
  );
}

function ProductRow({ product }: { product: ListedProduct }) {
  const { id, title, status } = product;
  return (
    <li className="flex gap-3 py-4 text-sm">
      <div className="w-16 shrink-0">
        <BookCover url={product.coverUrl} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="font-bold text-green-700">{tradeStatuses[status]}</p>
        <Link href={`/books/${product.bookId}`} className="font-medium break-words hover:underline">
          {title}
        </Link>
        <p className="break-keep text-neutral-600">
          등급 {grades[product.grade]} · {formatDate(product.createdAt)} 등록
        </p>
        {product.questionCount > 0 && status !== "HIDDEN" && (
          <Link
            href={`/products/${id}/questions`}
            aria-label={`${title} 질문 보기`}
            className="mt-1 inline-block break-keep text-green-700 underline"
          >
            질문 {product.questionCount.toLocaleString("ko-KR")}개
            {product.waitingQuestionCount > 0 && ` (답변 대기 ${product.waitingQuestionCount.toLocaleString("ko-KR")}개)`}
          </Link>
        )}
        {product.waitingOfferCount > 0 && status === "ON_SALE" && (
          <p className="mt-1">
            <Link href="/my-shop/offers" aria-label={`${title} 가격 제안 보기`} className="break-keep text-green-700 underline">
              답을 기다리는 가격 제안 {product.waitingOfferCount.toLocaleString("ko-KR")}개
            </Link>
          </p>
        )}
        {status === "HIDDEN" && (
          <p className="mt-1 break-words text-red-700">
            관리자가 숨긴 상품입니다. 삭제만 할 수 있습니다.
            {product.hiddenReason && ` 사유: ${product.hiddenReason}`}
          </p>
        )}
        {(status === "ON_SALE" || status === "HIDDEN") && (
          <div className="mt-2 flex flex-wrap items-start gap-4">
            {status === "ON_SALE" && (
              <Link href={`/my-shop/${id}/edit`} aria-label={`${title} 수정`} className="font-medium text-green-700 underline">
                수정
              </Link>
            )}
            <RemoveProduct id={id} title={title} />
          </div>
        )}
      </div>
      <div className="shrink-0 text-right">
        <p className="font-bold">{won(product.price)}</p>
        <p className="text-neutral-600">{product.shippingFee > 0 ? `배송비 ${won(product.shippingFee)}` : "무료 배송"}</p>
      </div>
    </li>
  );
}
