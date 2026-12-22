import type { Metadata } from "next";
import { Suspense } from "react";
import { getCart } from "@/lib/api";
import { CartView } from "./cart-view";

export const metadata: Metadata = { title: "장바구니 | 북네스트" };

export default function CartPage() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <h1 className="mb-8 text-2xl font-bold">장바구니</h1>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <CartContents />
      </Suspense>
    </main>
  );
}

async function CartContents() {
  return <CartView initialCart={await getCart()} />;
}
