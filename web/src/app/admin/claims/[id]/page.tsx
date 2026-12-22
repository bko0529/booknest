import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { won } from "@/components/book-card";
import { Lines } from "@/components/lines";
import { RefundSummary } from "@/components/refund-summary";
import { getReturn, requireAdmin } from "@/lib/api";
import { formatDate } from "@/lib/format-date";
import { formatPhone } from "@/lib/format-phone";
import { grades, productTypes, returnReasons, returnStatuses } from "@/lib/labels";
import { ReturnActions } from "./return-actions";

export const metadata: Metadata = { title: "반품 처리 | 북네스트" };

type Props = PageProps<"/admin/claims/[id]">;

export default function ReturnRequestPage({ params }: Props) {
  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <h1 className="mb-8 text-2xl font-bold">반품 처리</h1>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <Request params={params} />
      </Suspense>
      <Link href="/admin/claims" className="mt-10 inline-block text-green-700 underline">
        주문 클레임 목록으로 돌아가기
      </Link>
    </main>
  );
}

async function Request({ params }: { params: Props["params"] }) {
  await requireAdmin();
  const request = await getReturn((await params).id);
  if (!request) notFound();
  const { id, status, estimate } = request;
  return (
    <>
      <p className="mb-3 font-bold text-green-700">반품 {returnStatuses[status]}</p>
      <Lines
        rows={[
          ["상품", request.title],
          ["종류", `${productTypes[request.type]}${request.grade ? `, 등급 ${grades[request.grade]}` : ""}`],
          ["주문 금액", `${request.quantity}개, ${won(request.price * request.quantity)}`],
          ["주문번호", `${request.orderNo} (${formatDate(request.orderedAt)})`],
          ["회원", request.nickname],
          ["결제 정보", `${request.paymentMethod} ${won(request.payAmount)}`],
          ["회수할 곳", `${request.recipient}, ${formatPhone(request.phone)}, (${request.zipcode}) ${request.address}`],
          ["요청일", formatDate(request.requestedAt)],
          ["반품 사유", returnReasons[request.reason]],
        ]}
      />
      <h2 className="mt-8 mb-3 text-lg font-bold">상세 사유</h2>
      <p className="text-sm break-words whitespace-pre-line">{request.detail}</p>
      {request.imageUrls.length > 0 && (
        <ul className="mt-4 grid grid-cols-3 gap-3">
          {request.imageUrls.map((url, index) => (
            <li key={url}>
              <a href={url} target="_blank" rel="noreferrer">
                {/* 관리자만 볼 수 있는 사진이라 next/image로 줄이지 않고 그대로 보여준다. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={url}
                  alt={`회원이 올린 사진 ${index + 1}`}
                  className="aspect-square w-full rounded border border-neutral-200 object-cover"
                />
              </a>
            </li>
          ))}
        </ul>
      )}
      {estimate && <RefundSummary refund={estimate}>검수를 마치면 이 금액을 환불합니다.</RefundSummary>}
      {status === "COMPLETED" && (
        <p className="mt-8 font-medium">
          환불 {won(request.refundAmount ?? 0)}, 돌려준 적립금 {won(request.refundPoint ?? 0)}
        </p>
      )}
      {request.rejectReason && <p className="mt-8 break-words">거절 사유: {request.rejectReason}</p>}
      <ReturnActions key={status} id={id} status={status} />
    </>
  );
}
