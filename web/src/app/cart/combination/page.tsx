import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getCart } from "@/lib/api";
import { CombinationView } from "./combination-view";

export const metadata: Metadata = { title: "제일 싼 조합 찾기 | 북네스트" };

type Props = PageProps<"/cart/combination">;

export default function CombinationPage({ searchParams }: Props) {
  return (
    <main className="mx-auto max-w-4xl px-6 py-12">
      <p className="mb-4 text-sm">
        <Link href="/cart" className="underline">
          장바구니
        </Link>
      </p>
      <h1 className="mb-2 text-2xl font-bold">제일 싼 조합 찾기</h1>
      <p className="mb-8 break-keep text-neutral-600">
        같은 책의 다른 상품까지 비교해, 묶음 할인과 배송비를 합친 금액이 가장 적은 조합을 찾습니다.
      </p>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <Content searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

// 장바구니에서 고른 상품을 주소로 받는다. 예: /cart/combination?selected=12,15
async function Content({ searchParams }: { searchParams: Props["searchParams"] }) {
  const { selected } = await searchParams;
  const ids = typeof selected === "string" ? selected.split(",") : [];
  const cart = await getCart();
  const items = cart.groups.flatMap((group) => group.items).filter((item) => ids.includes(String(item.productId)));
  if (items.length === 0) {
    return (
      <p>
        고른 상품이 없습니다.{" "}
        <Link href="/cart" className="text-green-700 underline">
          장바구니에서 고르기
        </Link>
      </p>
    );
  }
  const productIds = items.map((item) => item.productId);
  return (
    // 고른 상품이 바뀌면 화면을 새로 시작한다.
    <CombinationView key={productIds.join(",")} productIds={productIds} titles={[...new Set(items.map((item) => item.title))]} />
  );
}
