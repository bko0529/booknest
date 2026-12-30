import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { findChosen, getAddresses, getSettlementAccount } from "@/lib/api";
import { chosenPath } from "@/lib/chosen-path";
import { SellForm } from "./sell-form";

export const metadata: Metadata = { title: "책 팔기 | 북네스트" };

type Props = PageProps<"/buyback">;

export default function BuybackPage({ searchParams }: Props) {
  return (
    <main className="mx-auto max-w-lg px-6 py-12">
      <h1 className="mb-2 text-2xl font-bold">책 팔기</h1>
      <p className="mb-2 break-keep text-neutral-600">
        다 읽은 책을 북네스트가 사들입니다. 신청하면 택배 기사가 책을 가지러 갑니다.
      </p>
      <p className="mb-8 text-sm">
        <Link href="/sell" className="font-medium text-green-700 underline">
          회원에게 팔 때와 가격 비교하기
        </Link>
      </p>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <Sell searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Sell({ searchParams }: Pick<Props, "searchParams">) {
  const params = await searchParams;
  const path = chosenPath("/buyback", params);
  const [addresses, account] = await Promise.all([getAddresses(path), getSettlementAccount(path)]);
  return <SellForm addresses={addresses} account={account} initial={await findChosen(params)} />;
}
