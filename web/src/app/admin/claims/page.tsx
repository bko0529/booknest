import type { Metadata } from "next";
import Link from "next/link";
import { type ReactNode, Suspense } from "react";
import { won } from "@/components/book-card";
import { Pagination } from "@/components/pagination";
import { type Claim, getCanceledItems, getReturns, requireAdmin } from "@/lib/api";
import { formatDate } from "@/lib/format-date";
import { grades, productTypes, returnReasons, returnStatuses } from "@/lib/labels";

export const metadata: Metadata = { title: "주문 클레임 | 북네스트" };

type Props = PageProps<"/admin/claims">;

export default function ClaimsPage({ searchParams }: Props) {
  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <h1 className="mb-6 text-2xl font-bold">주문 클레임</h1>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <Claims searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Claims({ searchParams }: { searchParams: Props["searchParams"] }) {
  await requireAdmin();
  const params = await searchParams;
  const canceled = params.type === "cancel";
  const page = typeof params.page === "string" ? params.page : "1";
  return (
    <>
      <nav aria-label="클레임 종류" className="mb-6 flex gap-6 border-b border-neutral-200">
        <Tab href="/admin/claims" selected={!canceled}>
          반품 요청
        </Tab>
        <Tab href="/admin/claims?type=cancel" selected={canceled}>
          구매 취소
        </Tab>
      </nav>
      {canceled ? <CanceledItems page={page} /> : <Returns page={page} />}
    </>
  );
}

function Tab({ href, selected, children }: { href: "/admin/claims" | "/admin/claims?type=cancel"; selected: boolean; children: string }) {
  return (
    <Link
      href={href}
      aria-current={selected ? "page" : undefined}
      className={`-mb-px border-b-2 pb-2 ${selected ? "border-green-700 font-bold" : "border-transparent text-neutral-600"}`}
    >
      {children}
    </Link>
  );
}

async function Returns({ page: requested }: { page: string }) {
  const { requests, total, page, pageSize } = await getReturns(requested);
  return (
    <>
      <Count total={total} order="처리할 요청 먼저" />
      <ul className="space-y-4">
        {requests.map((request) => (
          <ClaimCard key={request.id} claim={request} status={`반품 ${returnStatuses[request.status]}`}>
            <p>
              반품 사유: {returnReasons[request.reason]} ({formatDate(request.requestedAt)} 요청)
            </p>
            <Link
              href={`/admin/claims/${request.id}`}
              aria-label={`${request.title} 반품 요청 보기`}
              className="mt-2 inline-block text-green-700 underline"
            >
              {request.status === "REQUESTED" || request.status === "APPROVED" ? "처리하기" : "처리 결과 보기"}
            </Link>
          </ClaimCard>
        ))}
      </ul>
      {requests.length === 0 && <Empty total={total}>반품 요청이 없습니다.</Empty>}
      <Pagination page={page} pageSize={pageSize} total={total} href={(page) => ({ pathname: "/admin/claims", query: { page } })} />
    </>
  );
}

async function CanceledItems({ page: requested }: { page: string }) {
  const { items, total, page, pageSize } = await getCanceledItems(requested);
  return (
    <>
      <Count total={total} order="최근 주문 먼저" />
      <ul className="space-y-4">
        {items.map((item) => (
          <ClaimCard key={item.itemId} claim={item} status="취소 완료">
            <p>
              환불 {won(item.refundAmount ?? 0)}, 돌려준 적립금 {won(item.refundPoint ?? 0)}
            </p>
          </ClaimCard>
        ))}
      </ul>
      {items.length === 0 && <Empty total={total}>취소한 상품이 없습니다.</Empty>}
      <Pagination
        page={page}
        pageSize={pageSize}
        total={total}
        href={(page) => ({ pathname: "/admin/claims", query: { type: "cancel", page } })}
      />
    </>
  );
}

const Count = ({ total, order }: { total: number; order: string }) => (
  <p className="mb-4 text-sm text-neutral-600">
    모두 {total.toLocaleString("ko-KR")}건 ({order})
  </p>
);

const Empty = ({ total, children }: { total: number; children: string }) => (
  <p className="py-8 text-neutral-600">{total > 0 ? "이 페이지에는 내역이 없습니다." : children}</p>
);

function ClaimCard({ claim, status, children }: { claim: Claim; status: string; children: ReactNode }) {
  return (
    <li className="rounded-md border border-neutral-300 p-5 text-sm">
      <div className="flex flex-wrap justify-between gap-x-4">
        <h2 className="text-base font-bold break-words">{claim.title}</h2>
        <p className="font-bold text-green-700">{status}</p>
      </div>
      <p className="text-neutral-600">
        {productTypes[claim.type]}
        {claim.grade && `, 등급 ${grades[claim.grade]}`} · {claim.quantity}개 · {won(claim.price * claim.quantity)}
      </p>
      <p className="mt-3 break-words">
        주문번호 {claim.orderNo} ({formatDate(claim.orderedAt)})
      </p>
      <p className="break-words">
        {claim.nickname}님 · {claim.paymentMethod} {won(claim.payAmount)} 결제
      </p>
      {children}
    </li>
  );
}
