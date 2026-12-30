import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { won } from "@/components/book-card";
import { BookCover } from "@/components/book-cover";
import { Pagination } from "@/components/pagination";
import { getReceivedOffers, type ReceivedOffer } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format-date";
import { grades, offerStatuses } from "@/lib/labels";
import { AnswerOffer } from "./answer-offer";

export const metadata: Metadata = { title: "받은 가격 제안 | 북네스트" };

type Props = PageProps<"/my-shop/offers">;

export default function OffersPage({ searchParams }: Props) {
  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <p className="mb-4 text-sm">
        <Link href="/my-shop" className="underline">
          내 상점
        </Link>
      </p>
      <h1 className="mb-2 text-2xl font-bold">받은 가격 제안</h1>
      <p className="mb-8 text-sm break-keep text-neutral-600">
        48시간 안에 답해 주세요. 수락하면 제안한 회원이 24시간 동안 그 가격에 살 수 있고, 그동안 다른 회원도 판매가로 살 수 있습니다.
      </p>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <Offers searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Offers({ searchParams }: { searchParams: Props["searchParams"] }) {
  const params = await searchParams;
  const requested = typeof params.page === "string" ? params.page : "1";
  const { offers, total, page, pageSize } = await getReceivedOffers(requested, "/my-shop/offers");
  if (total === 0) {
    return <p className="break-keep">받은 가격 제안이 없습니다. 판매 등록이나 수정에서 가격 제안 받기를 켤 수 있습니다.</p>;
  }
  return (
    <>
      {offers.length === 0 && <p>이 페이지에는 가격 제안이 없습니다.</p>}
      <ul className="divide-y divide-neutral-200 border-y border-neutral-200">
        {offers.map((offer) => (
          <OfferRow key={offer.id} offer={offer} />
        ))}
      </ul>
      <Pagination page={page} pageSize={pageSize} total={total} href={(value) => `/my-shop/offers?page=${value}`} />
    </>
  );
}

function OfferRow({ offer }: { offer: ReceivedOffer }) {
  const { title, status } = offer;
  return (
    <li className="flex gap-3 py-4 text-sm">
      <div className="w-16 shrink-0">
        <BookCover url={offer.coverUrl} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="font-bold text-green-700">{offerStatuses[status]}</p>
        <Link href={`/books/${offer.bookId}`} className="font-medium break-words hover:underline">
          {title}
        </Link>
        <p className="break-words text-neutral-600">
          등급 {grades[offer.grade]} · {offer.buyerNickname}님 · {formatDate(offer.createdAt)} 제안
        </p>
        {status === "WAITING" && <p className="mt-1 break-keep">{formatDateTime(offer.expiresAt)}까지 답해 주세요.</p>}
        {status === "ACCEPTED" && <p className="mt-1 break-keep">{formatDateTime(offer.expiresAt)}까지 이 가격에 살 수 있습니다.</p>}
        {status === "WAITING" && <AnswerOffer id={offer.id} name={`${offer.buyerNickname}님의 「${title}」 ${won(offer.price)} 제안`} />}
      </div>
      <div className="shrink-0 text-right">
        <p className="font-bold">{won(offer.price)}</p>
        <p className="text-neutral-600">판매가 {won(offer.listedPrice)}</p>
      </div>
    </li>
  );
}
