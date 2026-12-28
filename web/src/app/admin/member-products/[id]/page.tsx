import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { won } from "@/components/book-card";
import { OwnerNote } from "@/components/owner-note";
import { Photos } from "@/components/photos";
import { getMemberProduct, requireAdmin } from "@/lib/api";
import { formatDate } from "@/lib/format-date";
import { grades, memberProductStatuses, reportReasons, reportStatuses } from "@/lib/labels";
import { ProductActions } from "./product-actions";

export const metadata: Metadata = { title: "판매 글 확인 | 북네스트" };

type Props = PageProps<"/admin/member-products/[id]">;

export default function AdminMemberProductPage({ params }: Props) {
  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <h1 className="mb-8 text-2xl font-bold">판매 글 확인</h1>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <Product params={params} />
      </Suspense>
      <Link href="/admin/product-reports" className="mt-10 inline-block text-green-700 underline">
        신고 목록으로 돌아가기
      </Link>
    </main>
  );
}

async function Product({ params }: { params: Props["params"] }) {
  await requireAdmin();
  const product = await getMemberProduct((await params).id);
  if (!product) notFound();
  const { id, title, status, description, hiddenReason, reports } = product;
  const rows = [
    ["판매 회원", product.sellerNickname],
    ["등급", grades[product.grade]],
    ["판매가", won(product.price)],
    ["배송비", product.shippingFee > 0 ? won(product.shippingFee) : "무료"],
    ["등록일", formatDate(product.createdAt)],
    ...(status === "HIDDEN" && hiddenReason ? [["숨김 사유", hiddenReason]] : []),
  ];
  return (
    <>
      <p className="font-bold text-green-700">{memberProductStatuses[status]}</p>
      <h2 className="text-lg font-bold break-words">
        <Link href={`/books/${product.bookId}`} className="hover:underline">
          {title}
        </Link>
      </h2>
      <dl className="mt-3 grid grid-cols-[4.5rem_1fr] gap-x-3 gap-y-2 text-sm">
        {rows.map(([name, value]) => (
          <div key={name} className="contents">
            <dt className="text-neutral-600">{name}</dt>
            <dd className="min-w-0 break-words">{value}</dd>
          </div>
        ))}
      </dl>
      <section className="mt-8">
        <h2 className="mb-2 text-lg font-bold">상태 설명과 사진</h2>
        <p className="break-words whitespace-pre-line">{description ?? "상태 설명이 없습니다."}</p>
        {product.ownerNote && <OwnerNote>{product.ownerNote}</OwnerNote>}
        <Photos urls={product.imageUrls} label="상품 사진" />
      </section>
      <section className="mt-8">
        <h2 className="mb-2 text-lg font-bold">신고 {reports.length.toLocaleString("ko-KR")}건</h2>
        {reports.length === 0 ? (
          <p className="text-neutral-600">접수된 신고가 없습니다.</p>
        ) : (
          <ul className="divide-y divide-neutral-200 border-y border-neutral-200 text-sm">
            {reports.map((report) => (
              <li key={report.id} className="py-3">
                <div className="flex flex-wrap justify-between gap-x-4">
                  <p className="font-bold">{reportReasons[report.reason]}</p>
                  <p className={report.status === "WAITING" ? "font-medium text-red-700" : "text-neutral-600"}>
                    {reportStatuses[report.status]}
                    {report.handledAt && ` (${formatDate(report.handledAt)} 처리)`}
                  </p>
                </div>
                <p className="mt-1 break-words whitespace-pre-line">{report.detail}</p>
                <p className="mt-1 break-words text-neutral-600">
                  {report.reporterNickname}님 · {formatDate(report.createdAt)} 신고
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
      <ProductActions id={id} status={status} waiting={reports.some((report) => report.status === "WAITING")} />
    </>
  );
}
