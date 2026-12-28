import { won } from "@/components/book-card";
import { BookCover } from "@/components/book-cover";
import { Lines } from "@/components/lines";
import type { BuybackDetail, BuybackItem } from "@/lib/api";
import { formatDate } from "@/lib/format-date";
import { buybackStatuses, grades, judgedGrades, payoutMethods } from "@/lib/labels";

type Row = [string, string];

// 회원과 관리자가 함께 보는 매입 신청 내용. guide는 상태 아래에 보여줄 안내다.
export function BuybackContent({ request, guide, rows = [] }: { request: BuybackDetail; guide?: string; rows?: Row[] }) {
  const { finalAmount, payoutAmount, payout, returnFee } = request;
  const expected = request.items.reduce((sum, item) => sum + item.expectedPrice, 0);
  const all: Row[] = [
    ["신청번호", request.requestNo],
    ["신청일", formatDate(request.createdAt)],
    ...rows,
    ["정산 방법", payoutMethods[request.payoutMethod]],
    ["수거 주소", request.pickupAddress],
    ["수거 접수번호", request.pickupNo ?? "-"],
    ["예상 매입가", won(expected)],
  ];
  if (finalAmount !== null) all.push(["매입 금액", won(finalAmount)]);
  if (returnFee > 0) all.push(["반송 배송비", `-${won(returnFee)}`]);
  if (payoutAmount !== null && request.status !== "RETURNED") {
    all.push(request.payoutMethod === "POINT" ? ["받은 적립금", `${won(payoutAmount)} (110%)`] : ["계좌 입금액", won(payoutAmount)]);
  }
  if (payout) all.push([payout.status === "DONE" ? "입금일" : "입금 예정일", payout.date.replaceAll("-", ".")]);
  return (
    <>
      <p className="text-lg font-bold text-green-700">{buybackStatuses[request.status]}</p>
      {guide && <p className="mt-1 break-keep">{guide}</p>}
      <div className="mt-6">
        <Lines rows={all} />
      </div>
      <h2 className="mt-10 mb-3 text-lg font-bold">신청한 책 ({request.items.length}권)</h2>
      <ul className="divide-y divide-neutral-200 border-y border-neutral-200 text-sm">
        {request.items.map((item) => (
          <Item key={item.id} item={item} />
        ))}
      </ul>
    </>
  );
}

function Item({ item }: { item: BuybackItem }) {
  return (
    <li className="flex gap-3 py-3">
      <div className="w-16 shrink-0">
        <BookCover url={item.coverUrl} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="font-medium break-words">{item.title}</p>
        <p className="text-neutral-600">
          신청 등급 {grades[item.requestedGrade]} · 예상 매입가 {won(item.expectedPrice)}
        </p>
        {item.judgedGrade && (
          <p>
            판정 등급 {judgedGrades[item.judgedGrade]}
            {item.finalPrice !== null && ` · 매입가 ${won(item.finalPrice)}`}
          </p>
        )}
        {item.judgedGrade && item.decision === "PENDING" && <p className="font-medium text-red-700">확인 필요</p>}
        {item.decision === "RETURNED" && <p className="font-medium">반송</p>}
      </div>
    </li>
  );
}
