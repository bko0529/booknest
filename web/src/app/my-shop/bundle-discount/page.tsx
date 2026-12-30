import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getBundleDiscount } from "@/lib/api";
import { BundleDiscountForm } from "./bundle-discount-form";

export const metadata: Metadata = { title: "묶음 할인 | 북네스트" };

export default function BundleDiscountPage() {
  return (
    <main className="mx-auto max-w-lg px-6 py-12">
      <p className="mb-4 text-sm">
        <Link href="/my-shop" className="underline">
          내 상점
        </Link>
      </p>
      <h1 className="mb-2 text-2xl font-bold">묶음 할인</h1>
      <ul className="mb-8 list-disc space-y-1 pl-5 text-sm break-keep text-neutral-600">
        <li>한 주문에서 내 상품을 2권 이상 사면 정한 금액을 한 번 할인합니다.</li>
        <li>할인 금액이 상품 금액 이상이면 할인하지 않습니다.</li>
        <li>정산할 때는 할인한 금액을 뺀 판매 금액으로 계산합니다.</li>
        <li>할인을 바꾸거나 해제해도 이미 받은 주문은 그대로입니다.</li>
      </ul>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <LoggedIn />
      </Suspense>
    </main>
  );
}

async function LoggedIn() {
  const amount = await getBundleDiscount("/my-shop/bundle-discount");
  // 저장하면 새 금액으로 폼을 다시 만든다.
  return <BundleDiscountForm key={amount} amount={amount} />;
}
