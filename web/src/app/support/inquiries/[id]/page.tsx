import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { InquiryContent } from "@/components/inquiry-content";
import { getMyInquiry, type Inquiry } from "@/lib/api";
import { DeleteInquiry } from "./delete-inquiry";

export const metadata: Metadata = { title: "문의 상세 | 북네스트" };

type Props = PageProps<"/support/inquiries/[id]">;

export default function InquiryPage({ params }: Props) {
  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <h1 className="mb-8 text-2xl font-bold">문의 상세</h1>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <InquiryDetail params={params} />
      </Suspense>
      <Link href="/support/inquiries" className="mt-10 inline-block text-green-700 underline">
        내 문의 내역으로
      </Link>
    </main>
  );
}

function TargetLink({ target }: { target: Inquiry["target"] }) {
  if (!target) return null;
  if (target.kind === "ORDER_ITEM" && !target.bought) return null;
  return (
    <Link
      href={target.kind === "BUYBACK" ? `/my-page/buybacks/${target.id}` : `/my-page/orders/${target.orderId}`}
      className="text-green-700 underline"
    >
      첨부한 내역 보기
    </Link>
  );
}

async function InquiryDetail({ params }: { params: Props["params"] }) {
  const { id } = await params;
  const inquiry = await getMyInquiry(id, `/support/inquiries/${id}`);
  if (!inquiry) notFound();
  return (
    <>
      <InquiryContent inquiry={inquiry} targetLink={<TargetLink target={inquiry.target} />} />
      {inquiry.status === "WAITING" && (
        <div className="mt-8 flex items-start gap-4">
          <Link href={`/support/inquiries/${inquiry.id}/edit`} className="font-medium text-green-700 underline">
            수정
          </Link>
          <DeleteInquiry id={inquiry.id} />
        </div>
      )}
    </>
  );
}
