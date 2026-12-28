import type { Metadata } from "next";
import Form from "next/form";
import { Suspense } from "react";
import { getSalesReport, requireAdmin } from "@/lib/api";
import { koreanToday } from "@/lib/format-date";
import { productTypes } from "@/lib/labels";

export const metadata: Metadata = { title: "판매 현황 | 북네스트" };

type Props = PageProps<"/admin/sales">;

export default function AdminSalesPage({ searchParams }: Props) {
  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <h1 className="mb-8 text-2xl font-bold">판매 현황</h1>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <Sales searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Sales({ searchParams }: { searchParams: Props["searchParams"] }) {
  await requireAdmin();
  const params = await searchParams;
  // 기간을 고르지 않으면 이번 달 1일부터 오늘까지 보여준다.
  const today = koreanToday();
  const from = typeof params.from === "string" ? params.from : `${today.slice(0, 8)}01`;
  const to = typeof params.to === "string" ? params.to : today;
  const report = await getSalesReport(from, to);
  return (
    <>
      <Form key={`${from}/${to}`} action="/admin/sales" className="mb-8 flex flex-wrap items-end gap-3">
        <DateInput name="from" label="시작일" value={from} />
        <DateInput name="to" label="종료일" value={to} />
        <button type="submit" className="rounded-md bg-green-700 px-4 py-2 font-medium text-white hover:bg-green-800">
          조회
        </button>
      </Form>
      {typeof report === "string" ? (
        <p role="alert" className="text-red-700">
          {report}
        </p>
      ) : (
        <>
          <table className="w-full text-left">
            <caption className="sr-only">
              {from}부터 {to}까지 판매 유형별 판매량과 매출
            </caption>
            <thead className="border-y border-neutral-300 text-sm">
              <tr>
                <th scope="col" className="py-2 pr-3">판매 유형</th>
                <th scope="col" className="py-2 pr-3 text-right">판매량</th>
                <th scope="col" className="py-2 text-right">매출</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200">
              {report.sales.map(({ type, quantity, revenue }) => (
                <tr key={type}>
                  <th scope="row" className="py-3 pr-3 font-normal">
                    {productTypes[type]}
                    {type === "MEMBER" && " 수수료"}
                  </th>
                  <td className="py-3 pr-3 text-right">{quantity.toLocaleString("ko-KR")}권</td>
                  <td className="py-3 text-right">{revenue.toLocaleString("ko-KR")}원</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-y border-neutral-300 font-bold">
              <tr>
                <th scope="row" className="py-3 pr-3">합계</th>
                <td className="py-3 pr-3 text-right">{report.totalQuantity.toLocaleString("ko-KR")}권</td>
                <td className="py-3 text-right">{report.totalRevenue.toLocaleString("ko-KR")}원</td>
              </tr>
            </tfoot>
          </table>
          <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-neutral-600">
            <li>이 기간에 구매확정된 상품만 셉니다.</li>
            <li>배송비는 빼고, 적립금으로 낸 금액은 넣은 금액입니다.</li>
            <li>회원 중고는 판매 금액이 아니라 북네스트가 받은 수수료입니다.</li>
          </ul>
        </>
      )}
    </>
  );
}

function DateInput({ name, label, value }: { name: string; label: string; value: string }) {
  return (
    <label className="text-sm font-medium">
      <span className="mb-1 block">{label}</span>
      <input
        type="date"
        name={name}
        defaultValue={value}
        required
        className="rounded-md border border-neutral-300 px-3 py-2 text-base font-normal"
      />
    </label>
  );
}
