import type { Metadata } from "next";
import Link from "next/link";
import { type ReactNode, Suspense } from "react";
import { won } from "@/components/book-card";
import { Pagination } from "@/components/pagination";
import { Tab, Tabs } from "@/components/tab";
import { getSettlements, type Settlement, type SettlementStatus } from "@/lib/api";
import { formatDate } from "@/lib/format-date";
import { settlementStatuses } from "@/lib/labels";

export const metadata: Metadata = { title: "정산 내역 | 북네스트" };

type Props = PageProps<"/my-shop/settlements">;

export default function SettlementsPage({ searchParams }: Props) {
  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <Link href="/my-shop" className="text-sm font-medium text-green-700 underline">
        내 상점
      </Link>
      <h1 className="mt-2 mb-2 text-2xl font-bold">정산 내역</h1>
      <p className="mb-8 text-sm break-keep text-neutral-600">
        거래가 완료되면 다음 날 정산 계좌로 보냅니다. 판매 금액에서 수수료 10%를 빼고 배송비를 더합니다. 배송비는 함께
        보낸 상품 중 하나에만 더합니다.
      </p>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <Settlements searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

const statuses: SettlementStatus[] = ["SCHEDULED", "DONE", "HOLD"];

async function Settlements({ searchParams }: { searchParams: Props["searchParams"] }) {
  const params = await searchParams;
  const { settlements, status, counts, page, pageSize } = await getSettlements(
    typeof params.status === "string" ? params.status : "SCHEDULED",
    typeof params.page === "string" ? params.page : "1",
    "/my-shop/settlements",
  );
  return (
    <>
      <Tabs label="정산 상태">
        {statuses.map((value) => (
          <Tab key={value} href={`/my-shop/settlements?status=${value}`} selected={value === status}>
            {settlementStatuses[value]} {counts[value]}
          </Tab>
        ))}
      </Tabs>
      <ul className="space-y-4">
        {settlements.map((settlement) => (
          <SettlementCard key={settlement.id} settlement={settlement} />
        ))}
      </ul>
      {settlements.length === 0 && (
        <p className="text-neutral-600">
          {counts[status] === 0 ? `${settlementStatuses[status]} 내역이 없습니다.` : "이 페이지에는 내역이 없습니다."}
        </p>
      )}
      <Pagination
        page={page}
        pageSize={pageSize}
        total={counts[status]}
        href={(value) => `/my-shop/settlements?status=${status}&page=${value}`}
      />
    </>
  );
}

function SettlementCard({ settlement }: { settlement: Settlement }) {
  return (
    <li className="rounded-md border border-neutral-300 p-5 text-sm">
      <h2 className="font-bold break-words">{settlement.title}</h2>
      <p className="mb-3 break-words text-neutral-600">주문번호 {settlement.orderNo}</p>
      {settlement.amount === null ? (
        <>
          <dl>
            <Row label="판매 금액">{won(settlement.saleAmount)}</Row>
          </dl>
          <p className="mt-3 break-keep text-red-700">분쟁 중인 상품입니다. 분쟁 처리가 끝날 때까지 정산을 보류합니다.</p>
        </>
      ) : (
        <>
          <dl className="space-y-1">
            <Row label="판매 금액">{won(settlement.saleAmount)}</Row>
            <Row label="수수료 (10%)">-{won(settlement.fee)}</Row>
            {settlement.shippingFee > 0 && <Row label="배송비">+{won(settlement.shippingFee)}</Row>}
            <Row label="정산 금액" strong>
              {won(settlement.amount)}
            </Row>
          </dl>
          <p className="mt-3 break-keep text-neutral-600">
            {formatDate(settlement.confirmedAt)} 거래 완료 ·{" "}
            {settlement.settledAt
              ? `${formatDate(settlement.settledAt)} 입금`
              : `${settlement.scheduledDate.replaceAll("-", ".")} 입금 예정`}
          </p>
          {settlement.status === "HOLD" && (
            <p className="mt-1 break-keep text-red-700">
              계좌로 보내지 못해 다시 보낼 예정입니다.{" "}
              <Link href="/my-page/settlement-account" className="underline">
                정산 계좌 확인하기
              </Link>
            </p>
          )}
        </>
      )}
    </li>
  );
}

const Row = ({ label, strong = false, children }: { label: string; strong?: boolean; children: ReactNode }) => (
  <div className={`flex justify-between gap-4 ${strong ? "border-t border-neutral-200 pt-2 font-bold" : ""}`}>
    <dt>{label}</dt>
    <dd>{children}</dd>
  </div>
);
