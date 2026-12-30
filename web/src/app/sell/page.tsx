import type { Metadata } from "next";
import { Suspense } from "react";
import { requireMe } from "@/lib/api";
import { CompareForm } from "./compare-form";

export const metadata: Metadata = { title: "팔 때 가격 비교 | 북네스트" };

export default function SellPage() {
  return (
    <main className="mx-auto max-w-2xl px-6 py-12">
      <h1 className="mb-2 text-2xl font-bold">팔 때 가격 비교</h1>
      <p className="mb-8 break-keep text-neutral-600">
        북네스트에 팔 때와 다른 회원에게 직접 팔 때 받을 금액을 나란히 보여드립니다.
      </p>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <Compare />
      </Suspense>
    </main>
  );
}

async function Compare() {
  await requireMe();
  return <CompareForm />;
}
