import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { won } from "@/components/book-card";
import { BookCover } from "@/components/book-cover";
import { Lines } from "@/components/lines";
import { type BuybackDetail, getBuyback } from "@/lib/api";
import { formatDate } from "@/lib/format-date";
import { buybackStatuses, grades, judgedGrades, payoutMethods } from "@/lib/labels";
import { CancelButton } from "./cancel-button";

export const metadata: Metadata = { title: "매입 신청 상세 | 북네스트" };

type Props = PageProps<"/my-page/buybacks/[id]">;

const guides: Partial<Record<BuybackDetail["status"], string>> = {
  PICKUP_WAIT: "택배 기사가 책을 가지러 갑니다. 책을 상자에 담아 준비해 주세요.",
  PICKED_UP: "책을 가져왔습니다. 도착하면 검수를 시작합니다.",
  INSPECTING: "책의 상태를 검수하고 있습니다.",
};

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

async function Buyback({ params }: { params: Props["params"] }) {
  const { id } = await params;
  const request = await getBuyback(id, `/my-page/buybacks/${id}`);
  if (!request) notFound();
  const guide = guides[request.status];
  const expected = request.items.reduce((sum, item) => sum + item.expectedPrice, 0);
  const rows: [string, string][] = [
    ["신청번호", request.requestNo],
    ["신청일", formatDate(request.createdAt)],
    ["정산 방법", payoutMethods[request.payoutMethod]],
    ["수거 주소", request.pickupAddress],
    ["수거 접수번호", request.pickupNo ?? "-"],
    ["예상 매입가", won(expected)],
    ...(request.returnFee > 0 ? [["반송 배송비", `-${won(request.returnFee)}`] as [string, string]] : []),
    ...(request.finalAmount !== null ? [["매입 금액", won(request.finalAmount)] as [string, string]] : []),
  ];
  return (
    <>
      <p className="text-lg font-bold text-green-700">{buybackStatuses[request.status]}</p>
      {guide && <p className="mt-1 break-keep">{guide}</p>}
      <div className="mt-6">
        <Lines rows={rows} />
      </div>
      <h2 className="mt-10 mb-3 text-lg font-bold">신청한 책 ({request.items.length}권)</h2>
      <ul className="divide-y divide-neutral-200 border-y border-neutral-200 text-sm">
        {request.items.map((item) => (
          <li key={item.id} className="flex gap-3 py-3">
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
              {item.decision === "RETURNED" && <p className="font-medium">반송</p>}
            </div>
          </li>
        ))}
      </ul>
      {request.status === "PICKUP_WAIT" && <CancelButton id={request.id} />}
    </>
  );
}
