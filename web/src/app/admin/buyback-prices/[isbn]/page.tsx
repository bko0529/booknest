import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { won } from "@/components/book-card";
import { getBuybackQuote, requireAdmin } from "@/lib/api";
import { PriceForm } from "./price-form";

export const metadata: Metadata = { title: "매입가 수정 | 북네스트" };

type Props = PageProps<"/admin/buyback-prices/[isbn]">;

export default function BuybackPricePage({ params }: Props) {
  return (
    <main className="mx-auto max-w-lg px-6 py-12">
      <h1 className="mb-8 text-2xl font-bold">매입가 수정</h1>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <Book params={params} />
      </Suspense>
      <Link href="/admin/buyback-prices" className="mt-8 inline-block text-sm underline">
        매입가 목록으로
      </Link>
    </main>
  );
}

async function Book({ params }: { params: Props["params"] }) {
  await requireAdmin();
  const quote = await getBuybackQuote((await params).isbn);
  if (!quote) return <p>도서를 찾을 수 없습니다. ISBN을 다시 확인해 주세요.</p>;
  const { book, prices, unavailable } = quote;
  return (
    <>
      <p className="text-lg font-medium break-words">{book.title}</p>
      <p className="text-sm break-words text-neutral-600">
        {book.author} · {book.publisher} · 정가 {won(book.listPrice)}
      </p>
      <p className="mt-1 text-sm text-neutral-600">ISBN {book.isbn}</p>
      {unavailable === "ENOUGH_STOCK" && (
        <p className="mt-4 rounded-md bg-neutral-100 p-4 text-sm break-keep">
          판매 중인 직매입 중고가 10권 이상이라, 매입가가 있어도 회원에게는 매입 불가로 나옵니다.
        </p>
      )}
      <PriceForm key={book.isbn} isbn={book.isbn} listPrice={book.listPrice} prices={prices} />
    </>
  );
}
