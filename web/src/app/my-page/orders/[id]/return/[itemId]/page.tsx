import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getReturnPreview } from "@/lib/api";
import { ReturnForm } from "./return-form";

export const metadata: Metadata = { title: "반품 요청 | 북네스트" };

type Props = PageProps<"/my-page/orders/[id]/return/[itemId]">;

export default function ReturnPage({ params }: Props) {
  return (
    <main className="mx-auto max-w-lg px-6 py-12">
      <h1 className="mb-8 text-2xl font-bold">반품 요청</h1>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <Return params={params} />
      </Suspense>
    </main>
  );
}

async function Return({ params }: { params: Props["params"] }) {
  const { id, itemId } = await params;
  const preview = await getReturnPreview(itemId, `/my-page/orders/${id}/return/${itemId}`);
  if (!preview) notFound();
  if ("reason" in preview) {
    return (
      <>
        <p className="break-keep">{preview.reason}</p>
        <Link href={`/my-page/orders/${id}`} className="mt-6 inline-block text-green-700 underline">
          주문 상세로 돌아가기
        </Link>
      </>
    );
  }
  return (
    <>
      <p className="font-medium break-words">{preview.title}</p>
      <p className="mt-1 mb-8 text-sm text-neutral-600">
        {preview.quantity}개{preview.quantity > 1 && " (수량 전체를 함께 반품합니다)"}
      </p>
      <ReturnForm itemId={itemId} preview={preview} />
    </>
  );
}
