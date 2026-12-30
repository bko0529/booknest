import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { won } from "@/components/book-card";
import { BookCover } from "@/components/book-cover";
import { TargetPrice } from "@/components/target-price";
import { WishButton } from "@/components/wish-button";
import { getBook, getMe, getMyOffers, getWish } from "@/lib/api";
import type { Viewer } from "./report-product";
import { ReviewSection } from "./review-section";
import { Reviews } from "./reviews";
import { SaleTabs } from "./sale-tabs";

type Props = PageProps<"/books/[id]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const book = await getBook((await params).id);
  if (!book) return { title: "도서 상세 | 북네스트", robots: { index: false } };
  return { title: `${book.title} | 북네스트`, description: book.description?.slice(0, 150) };
}

export default function BookPage({ params, searchParams }: Props) {
  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <Book params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Book({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const book = await getBook((await params).id);
  if (!book) {
    return (
      <>
        <h1 className="mb-4 text-2xl font-bold">도서를 찾을 수 없습니다.</h1>
        <Link href="/books" className="underline">
          도서 검색으로
        </Link>
      </>
    );
  }
  return (
    <>
      <div className="flex flex-col gap-8 sm:flex-row">
        <div className="w-44 shrink-0">
          <BookCover url={book.coverUrl} />
        </div>
        <div className="min-w-0">
          <h1 className="text-2xl font-bold break-words">{book.title}</h1>
          <p className="mt-2">
            {book.reviewCount > 0
              ? `평점 ${book.ratingAvg.toFixed(1)} / 5 (리뷰 ${book.reviewCount.toLocaleString("ko-KR")}개)`
              : "아직 평점이 없습니다."}
          </p>
          <dl className="mt-5 grid grid-cols-[4.5rem_1fr] gap-y-2 text-sm">
            <dt className="text-neutral-600">저자</dt>
            <dd>{book.author}</dd>
            <dt className="text-neutral-600">출판사</dt>
            <dd>{book.publisher}</dd>
            <dt className="text-neutral-600">출간일</dt>
            <dd>{book.publishedDate?.replaceAll("-", ". ") ?? "정보 없음"}</dd>
            <dt className="text-neutral-600">ISBN</dt>
            <dd>{book.isbn}</dd>
            <dt className="text-neutral-600">정가</dt>
            <dd>{won(book.listPrice)}</dd>
          </dl>
          <div className="mt-6">
            <Suspense fallback={<p className="py-2 text-sm text-neutral-600">관심 도서 확인 중...</p>}>
              <Wish bookId={book.id} title={book.title} listPrice={book.listPrice} />
            </Suspense>
          </div>
        </div>
      </div>
      <section className="mt-12">
        <h2 className="mb-1 text-xl font-bold">가격 비교</h2>
        <p className="mb-6 text-sm text-neutral-600">책등에는 유형마다 가장 싼 가격을 적었습니다. 배송비는 뺀 가격입니다.</p>
        <SaleTabs book={book} viewer={getViewer()} offers={getMyOffers(book.id)} />
      </section>
      <TextSection title="책 소개" text={book.description} />
      <TextSection title="목차" text={book.toc} />
      <ReviewSection>
        <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
          <Reviews bookId={book.id} searchParams={searchParams} />
        </Suspense>
      </ReviewSection>
    </>
  );
}

// 브라우저로 보내는 값이라 필요한 것만 꺼낸다.
async function getViewer(): Promise<Viewer> {
  const me = await getMe();
  return me && { id: me.id, isAdmin: me.role === "ADMIN" };
}

async function Wish({ bookId, title, listPrice }: { bookId: number; title: string; listPrice: number }) {
  const wish = await getWish(bookId);
  return (
    <>
      <WishButton bookId={bookId} title={title} wished={wish && wish.wished} />
      {wish?.wished && (
        <div className="mt-3 text-sm">
          <TargetPrice bookId={bookId} title={title} listPrice={listPrice} targetPrice={wish.targetPrice} />
        </div>
      )}
    </>
  );
}

function TextSection({ title, text }: { title: string; text: string | null }) {
  if (!text) return null;
  return (
    <section className="mt-12">
      <h2 className="mb-3 text-xl font-bold">{title}</h2>
      <p className="leading-7 break-words whitespace-pre-line">{text}</p>
    </section>
  );
}
