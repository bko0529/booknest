import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { won } from "@/components/book-card";
import { DisputeContent } from "@/components/dispute-content";
import { getCarriers, getMyDispute, type MyDispute } from "@/lib/api";
import { formatDate } from "@/lib/format-date";
import { ReplyForm } from "./reply-form";
import { SendBackForm } from "./send-back-form";

export const metadata: Metadata = { title: "분쟁 | 북네스트" };

type Props = PageProps<"/disputes/[id]">;

// 신고한 구매 회원과 판매 회원이 함께 보는 화면
export default function DisputePage({ params }: Props) {
  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <h1 className="mb-8 text-2xl font-bold">분쟁</h1>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <Dispute params={params} />
      </Suspense>
    </main>
  );
}

async function Dispute({ params }: { params: Props["params"] }) {
  const { id } = await params;
  const dispute = await getMyDispute(id, `/disputes/${id}`);
  if (!dispute) notFound();
  return (
    <>
      <p className="mb-6 rounded-md bg-neutral-100 p-4 text-sm break-keep">{guide(dispute)}</p>
      <DisputeContent dispute={dispute} />
      {dispute.refundAmount !== null && (
        <p className="mt-8 font-medium">
          환불 {won(dispute.refundAmount)}, 돌려받은 적립금 {won(dispute.refundPoint ?? 0)}
        </p>
      )}
      {dispute.canReply && <ReplyForm id={dispute.id} />}
      {dispute.canSendBack && <SendBackForm id={dispute.id} carriers={await getCarriers()} />}
      <Link
        href={dispute.orderId ? `/my-page/orders/${dispute.orderId}` : "/my-shop/sales"}
        className="mt-10 inline-block text-green-700 underline"
      >
        {dispute.orderId ? "주문 상세로 돌아가기" : "판매 내역으로 돌아가기"}
      </Link>
    </>
  );
}

// 지금 할 일이나 처리 결과를 알려준다.
function guide({ role, status, reason, canReply, canSendBack, replyDeadline, returnDeadline, returnTrackingNo }: MyDispute) {
  const buyer = role === "BUYER";
  switch (status) {
    case "REPLY_WAIT":
      if (buyer) return "판매 회원의 소명을 기다리고 있습니다. 3일이 지나면 소명이 없어도 관리자가 판정합니다.";
      return canReply
        ? `${formatDate(replyDeadline)}까지 소명을 등록해 주세요. 소명이 없으면 신고 내용만 보고 판정합니다.`
        : "소명 기한이 지났습니다. 관리자가 판정합니다.";
    case "JUDGE_WAIT":
      return "관리자가 양쪽 내용을 확인하고 있습니다. 결과가 나오면 알려드립니다.";
    case "RETURN_WAIT":
      if (returnTrackingNo) return "상품을 돌려보내는 중입니다. 판매 회원에게 도착하면 환불합니다.";
      if (canSendBack) {
        return `환불이 결정되었습니다. ${formatDate(returnDeadline!)}까지 받은 택배에 적힌 보내는 사람의 주소로 상품을 착불로 보내고, 아래에 송장번호를 입력해 주세요. 기한이 지나면 환불하지 않고 판매 회원에게 정산합니다.`;
      }
      return buyer
        ? "반송 기한이 지났습니다. 곧 정산으로 처리합니다."
        : "환불이 결정되었습니다. 구매 회원이 상품을 착불로 돌려보내며, 배송비는 판매 회원이 냅니다.";
    case "CLOSED_REFUND":
      return `환불로 처리했습니다.${reason === "NOT_RECEIVED" ? "" : " 상품은 판매 회원에게 돌아갔습니다."}`;
    case "CLOSED_SETTLE":
      return buyer
        ? "거래 완료로 처리했습니다. 판매 대금은 판매 회원에게 정산합니다."
        : "거래 완료로 처리했습니다. 판매 대금은 정산 내역에서 확인할 수 있습니다.";
  }
}
