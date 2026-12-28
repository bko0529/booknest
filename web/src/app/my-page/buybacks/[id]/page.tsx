import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BuybackContent } from "@/components/buyback-content";
import { type BuybackDetail, getBuyback } from "@/lib/api";
import { formatDate } from "@/lib/format-date";
import { CancelButton } from "./cancel-button";
import { ReplyForm } from "./reply-form";

export const metadata: Metadata = { title: "매입 신청 상세 | 북네스트" };

type Props = PageProps<"/my-page/buybacks/[id]">;

export default function BuybackPage({ params }: Props) {
  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <h1 className="mb-8 text-2xl font-bold">매입 신청 상세</h1>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <Buyback params={params} />
      </Suspense>
      <Link href="/my-page/buybacks" className="mt-10 inline-block text-green-700 underline">
        매입 신청 내역으로
      </Link>
    </main>
  );
}

function guideOf({ status, canReply, replyDeadline, payout, payoutAmount }: BuybackDetail): string | undefined {
  switch (status) {
    case "PICKUP_WAIT":
      return "택배 기사가 책을 가지러 갑니다. 책을 상자에 담아 준비해 주세요.";
    case "PICKED_UP":
      return "책을 가져왔습니다. 도착하면 검수를 시작합니다.";
    case "INSPECTING":
      return "책의 상태를 검수하고 있습니다.";
    case "REPLY_WAIT":
      return canReply
        ? `신청한 등급과 다른 책이 있습니다. ${formatDate(replyDeadline!)}까지 확인해 주세요. 답이 없으면 매입가가 바뀐 책을 반송합니다.`
        : "응답 기한이 지났습니다. 매입가가 바뀐 책은 반송합니다.";
    case "CONFIRMED":
      return payout?.status === "HOLD"
        ? "계좌로 보내지 못해 다시 보낼 예정입니다. 정산 계좌를 확인해 주세요."
        : "매입이 확정되어 정산 계좌로 보낼 예정입니다.";
    case "COMPLETED":
      return payoutAmount === 0 ? "반송 배송비를 빼면 드릴 매입 대금이 없습니다." : undefined;
    case "RETURNED":
      return "신청한 책을 모두 반송합니다. 반송 배송비는 받지 않습니다.";
  }
}

async function Buyback({ params }: { params: Props["params"] }) {
  const { id } = await params;
  const request = await getBuyback(id, `/my-page/buybacks/${id}`);
  if (!request) notFound();
  return (
    <>
      <BuybackContent request={request} guide={guideOf(request)} />
      {request.payout?.status === "HOLD" && (
        <Link href="/my-page/settlement-account" className="mt-6 inline-block text-green-700 underline">
          정산 계좌 확인하기
        </Link>
      )}
      {request.canReply && <ReplyForm request={request} />}
      {request.status === "PICKUP_WAIT" && <CancelButton id={request.id} />}
    </>
  );
}
