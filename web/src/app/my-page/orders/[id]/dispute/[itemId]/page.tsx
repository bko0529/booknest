import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getDisputePreview } from "@/lib/api";
import { DisputeForm } from "./dispute-form";

export const metadata: Metadata = { title: "분쟁 신고 | 북네스트" };

type Props = PageProps<"/my-page/orders/[id]/dispute/[itemId]">;

export default function DisputeFormPage({ params }: Props) {
  return (
    <main className="mx-auto max-w-lg px-6 py-12">
      <h1 className="mb-8 text-2xl font-bold">분쟁 신고</h1>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <Dispute params={params} />
      </Suspense>
    </main>
  );
}

async function Dispute({ params }: { params: Props["params"] }) {
  const { id, itemId } = await params;
  const preview = await getDisputePreview(itemId, `/my-page/orders/${id}/dispute/${itemId}`);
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
      <p className="mt-1 mb-8 text-sm break-keep text-neutral-600">
        신고하면 판매 대금 정산을 멈춥니다. 판매 회원이 3일 안에 소명하면 관리자가 양쪽 내용을 확인하고 환불 또는 정산을
        결정합니다.
      </p>
      <DisputeForm itemId={itemId} preview={preview} />
    </>
  );
}
