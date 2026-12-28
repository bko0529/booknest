import type { Metadata } from "next";
import { Suspense } from "react";
import { getAddresses, getSettlementAccount } from "@/lib/api";
import { SellForm } from "./sell-form";

export const metadata: Metadata = { title: "책 팔기 | 북네스트" };

export default function BuybackPage() {
  return (
    <main className="mx-auto max-w-lg px-6 py-12">
      <h1 className="mb-2 text-2xl font-bold">책 팔기</h1>
      <p className="mb-8 break-keep text-neutral-600">
        다 읽은 책을 북네스트가 사들입니다. 신청하면 택배 기사가 책을 가지러 갑니다.
      </p>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <Sell />
      </Suspense>
    </main>
  );
}

async function Sell() {
  const [addresses, account] = await Promise.all([getAddresses("/buyback"), getSettlementAccount("/buyback")]);
  return <SellForm addresses={addresses} account={account} />;
}
