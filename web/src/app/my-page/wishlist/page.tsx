import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Card, Prices } from "@/components/book-card";
import { TargetPrice } from "@/components/target-price";
import { WishButton } from "@/components/wish-button";
import { getWishlist, requireMe } from "@/lib/api";

export const metadata: Metadata = { title: "관심 도서 | 북네스트" };

export default function WishlistPage() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <h1 className="mb-8 text-2xl font-bold">관심 도서</h1>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <Wishlist />
      </Suspense>
    </main>
  );
}

async function Wishlist() {
  await requireMe();
  const books = await getWishlist();
  if (books.length === 0) {
    return (
      <p>
        등록한 관심 도서가 없습니다.{" "}
        <Link href="/books" className="text-green-700 underline">
          도서 검색하기
        </Link>
      </p>
    );
  }
  return (
    <>
      <p className="mb-6 text-sm text-neutral-600">{books.length}권 / 최대 100권</p>
      <ol className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-4">
        {books.map((book) => (
          <Card key={book.id} bookId={book.id} title={book.title} author={book.author} coverUrl={book.coverUrl}>
            <Prices book={book} />
            {book.newPrice === null && book.usedLowestPrice === null && (
              <p className="text-neutral-600">지금 판매하는 상품이 없습니다.</p>
            )}
            {/* 칸 전체를 덮은 도서 링크보다 위에 두어 버튼이 눌리게 한다. */}
            <div className="relative z-10 mt-2 w-fit">
              <WishButton bookId={book.id} title={book.title} wished />
              <div className="mt-2">
                <TargetPrice bookId={book.id} title={book.title} listPrice={book.listPrice} targetPrice={book.targetPrice} />
              </div>
            </div>
          </Card>
        ))}
      </ol>
    </>
  );
}
