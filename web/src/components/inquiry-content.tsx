import type { ReactNode } from "react";
import { Lines } from "@/components/lines";
import { Photos } from "@/components/photos";
import type { Inquiry } from "@/lib/api";
import { formatDate } from "@/lib/format-date";
import { inquiryStatuses, supportCategories } from "@/lib/labels";

// 회원과 관리자가 함께 보는 문의 내용. targetLink는 첨부한 내역으로 가는 링크다.
export function InquiryContent({
  inquiry,
  rows = [],
  targetLink,
}: {
  inquiry: Inquiry;
  rows?: [string, string][];
  targetLink?: ReactNode;
}) {
  const { target } = inquiry;
  const all: [string, string][] = [
    ["유형", supportCategories[inquiry.category]],
    ["등록일", formatDate(inquiry.createdAt)],
    ...rows,
  ];
  if (target?.kind === "ORDER_ITEM") {
    all.push([target.bought ? "첨부한 주문" : "첨부한 판매", `${target.title} (주문번호 ${target.orderNo})`]);
  }
  if (target?.kind === "BUYBACK") all.push(["첨부한 매입 신청", `${target.title} (신청번호 ${target.requestNo})`]);
  return (
    <>
      <p className="font-bold text-green-700">{inquiryStatuses[inquiry.status]}</p>
      <h2 className="mt-1 mb-4 text-lg font-bold break-words">{inquiry.title}</h2>
      <Lines rows={all} />
      {targetLink && <p className="mt-2 text-sm">{targetLink}</p>}
      <p className="mt-6 break-words whitespace-pre-line">{inquiry.content}</p>
      <Photos urls={inquiry.imageUrls} label="문의 사진" />
      {inquiry.answer !== null && (
        <section className="mt-8 rounded-md bg-neutral-100 p-5">
          <h3 className="mb-2 font-bold">
            북네스트 답변{" "}
            <span className="text-sm font-normal text-neutral-600">{formatDate(inquiry.answeredAt!)}</span>
          </h3>
          <p className="break-words whitespace-pre-line">{inquiry.answer}</p>
        </section>
      )}
    </>
  );
}
