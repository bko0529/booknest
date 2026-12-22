import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getAddresses, getOrderPreview } from "@/lib/api";
import { CheckoutView } from "./checkout-view";

export const metadata: Metadata = { title: "구매 | 북네스트" };

type Props = PageProps<"/checkout">;

export default function CheckoutPage({ searchParams }: Props) {
  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <h1 className="mb-8 text-2xl font-bold">구매</h1>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <Checkout searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

// 살 상품은 주소로 받는다. 예: /checkout?items=12:2,15:1 (상품 번호:수량)
async function Checkout({ searchParams }: { searchParams: Props["searchParams"] }) {
  const { items } = await searchParams;
  const itemsText = typeof items === "string" ? items : "";
  const path = `/checkout?items=${itemsText}`;
  const [preview, addresses] = await Promise.all([getOrderPreview(itemsText, path), getAddresses(path)]);
  if ("message" in preview) {
    return (
      <>
        <p role="alert" className="mb-4">
          {preview.message}
        </p>
        <Link href="/cart" className="text-green-700 underline">
          장바구니로 돌아가기
        </Link>
      </>
    );
  }
  return (
    // 서버에서 받은 내용이 바뀌면 화면을 새로 시작한다.
    <CheckoutView
      key={JSON.stringify([preview, addresses])}
      items={itemsText}
      path={path}
      initialPreview={preview}
      initialAddresses={addresses}
    />
  );
}
