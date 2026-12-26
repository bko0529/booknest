import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getSellerStatus } from "@/lib/api";
import { formatDate } from "@/lib/format-date";
import { SellBook } from "./sell-book";

export const metadata: Metadata = { title: "판매 등록 | 북네스트" };

export default function NewProductPage() {
  return (
    <main className="mx-auto max-w-lg px-6 py-12">
      <h1 className="mb-8 text-2xl font-bold">판매 등록</h1>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <CanSell />
      </Suspense>
    </main>
  );
}

async function CanSell() {
  const { hasAccount, restrictedUntil } = await getSellerStatus("/my-shop/new");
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
  return <SellBook />;
}
