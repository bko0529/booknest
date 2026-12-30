import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { findChosen, getSellerStatus } from "@/lib/api";
import { chosenPath } from "@/lib/chosen-path";
import { formatDate } from "@/lib/format-date";
import { SellBook } from "./sell-book";

export const metadata: Metadata = { title: "판매 등록 | 북네스트" };

type Props = PageProps<"/my-shop/new">;

export default function NewProductPage({ searchParams }: Props) {
  return (
    <main className="mx-auto max-w-lg px-6 py-12">
      <h1 className="mb-2 text-2xl font-bold">판매 등록</h1>
      <p className="mb-8 text-sm">
        <Link href="/sell" className="font-medium text-green-700 underline">
          북네스트에 팔 때와 가격 비교하기
        </Link>
      </p>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <CanSell searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function CanSell({ searchParams }: Pick<Props, "searchParams">) {
  const params = await searchParams;
  const { hasAccount, restrictedUntil } = await getSellerStatus(chosenPath("/my-shop/new", params));
  if (restrictedUntil) {
    return (
      <p className="break-keep">
        판매 제한 중입니다. {formatDate(restrictedUntil)}까지 새로 판매 등록할 수 없습니다.
      </p>
    );
  }
  if (!hasAccount) {
    return (
      <>
        <p className="break-keep">판매 대금을 받을 정산 계좌를 먼저 등록해 주세요.</p>
        <Link href="/my-page/settlement-account" className="mt-6 inline-block font-medium text-green-700 underline">
          정산 계좌 등록하기
        </Link>
      </>
    );
  }
  const chosen = await findChosen(params);
  return <SellBook key={chosen && `${chosen.book.isbn}-${chosen.grade}`} initial={chosen} />;
}
