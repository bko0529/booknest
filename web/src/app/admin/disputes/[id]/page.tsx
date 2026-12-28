import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { won } from "@/components/book-card";
import { DisputeContent } from "@/components/dispute-content";
import { getDispute, requireAdmin } from "@/lib/api";
import { JudgeActions } from "./judge-actions";
import { RestrictSeller } from "./restrict-seller";

export const metadata: Metadata = { title: "분쟁 처리 | 북네스트" };

type Props = PageProps<"/admin/disputes/[id]">;

export default function AdminDisputePage({ params }: Props) {
  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <h1 className="mb-8 text-2xl font-bold">분쟁 처리</h1>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <Dispute params={params} />
      </Suspense>
      <Link href="/admin/disputes" className="mt-10 inline-block text-green-700 underline">
        분쟁 목록으로 돌아가기
      </Link>
    </main>
  );
}

async function Dispute({ params }: { params: Props["params"] }) {
  await requireAdmin();
  const dispute = await getDispute((await params).id);
  if (!dispute) notFound();
  const { id, status, reason, estimate, refundAmount, refundPoint, sellerNickname } = dispute;
  return (
    <>
      <DisputeContent
        dispute={dispute}
        rows={[
          ["구매 회원", dispute.buyerNickname],
          ["판매 회원", sellerNickname],
        ]}
      />
      {estimate && (
        <p className="mt-8 text-sm break-keep">
          환불하면 {won(estimate.refundAmount)}을 결제 수단으로, {won(estimate.refundPoint)}을 적립금으로 돌려줍니다.
        </p>
      )}
      {refundAmount !== null && (
        <p className="mt-8 font-medium">
          환불 {won(refundAmount)}, 돌려준 적립금 {won(refundPoint ?? 0)}
        </p>
      )}
      {status === "JUDGE_WAIT" && <JudgeActions id={id} notReceived={reason === "NOT_RECEIVED"} />}
      {(status === "RETURN_WAIT" || status === "CLOSED_REFUND") && (
        <RestrictSeller id={id} nickname={sellerNickname} restrictedUntil={dispute.restrictedUntil} />
      )}
    </>
  );
}
