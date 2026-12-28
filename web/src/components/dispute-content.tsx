import type { ReactNode } from "react";
import type { DisputeContent as Content } from "@/lib/api";
import { formatDate } from "@/lib/format-date";
import { disputeReasons, disputeStatuses, grades } from "@/lib/labels";
import { won } from "./book-card";
import { Lines } from "./lines";
import { Photos } from "./photos";

// 분쟁의 상품, 신고 내용, 소명 내용. 두 회원과 관리자의 화면이 함께 쓴다.
export function DisputeContent({ dispute, rows = [] }: { dispute: Content; rows?: [string, string][] }) {
  const { status, returnCarrier, returnTrackingNo, returnDeadline } = dispute;
  return (
    <>
      <p className="mb-3 font-bold text-green-700">{disputeStatuses[status]}</p>
      <Lines
        rows={[
          ["상품", `${dispute.title} (등급 ${grades[dispute.grade]})`],
          ["판매 금액", won(dispute.amount)],
          ["주문번호", dispute.orderNo],
          ...rows,
          ["신고일", formatDate(dispute.openedAt)],
          ["분쟁 사유", disputeReasons[dispute.reason]],
          ...(returnTrackingNo
            ? ([["반송 송장", `${returnCarrier} ${returnTrackingNo}`]] satisfies [string, string][])
            : returnDeadline
              ? ([["반송 기한", formatDate(returnDeadline)]] satisfies [string, string][])
              : []),
          ...(dispute.closedAt ? ([["처리일", formatDate(dispute.closedAt)]] satisfies [string, string][]) : []),
        ]}
      />
      <Section title="신고 내용">
        <p className="text-sm break-words whitespace-pre-line">{dispute.detail}</p>
        <Photos urls={dispute.imageUrls} label="구매 회원이 올린 사진" />
      </Section>
      <Section title="소명 내용">
        <p className={`text-sm break-words whitespace-pre-line ${dispute.reply ? "" : "text-neutral-600"}`}>
          {dispute.reply ??
            (status === "REPLY_WAIT"
              ? `${formatDate(dispute.replyDeadline)}까지 판매 회원의 소명을 기다립니다.`
              : "소명 없음")}
        </p>
        <Photos urls={dispute.replyImageUrls} label="판매 회원이 올린 사진" />
      </Section>
    </>
  );
}

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="mt-8">
    <h2 className="mb-3 text-lg font-bold">{title}</h2>
    {children}
  </section>
);
