import type { Metadata } from "next";
import { Suspense } from "react";
import { getBanks, getSettlementAccount } from "@/lib/api";
import { SettlementAccountForm } from "./settlement-account-form";

export const metadata: Metadata = { title: "정산 계좌 | 북네스트" };

export default function SettlementAccountPage() {
  return (
    <main className="mx-auto max-w-lg px-6 py-12">
      <h1 className="mb-2 text-2xl font-bold">정산 계좌</h1>
      <p className="mb-8 text-sm break-keep text-neutral-600">
        책을 판 대금을 받을 계좌입니다. 본인 이름으로 된 계좌만 등록할 수 있습니다.
      </p>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <LoggedIn />
      </Suspense>
    </main>
  );
}

async function LoggedIn() {
  const [account, banks] = await Promise.all([getSettlementAccount("/my-page/settlement-account"), getBanks()]);
  return <SettlementAccountForm account={account} banks={banks} />;
}
