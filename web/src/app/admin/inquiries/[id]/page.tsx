import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { InquiryContent } from "@/components/inquiry-content";
import { getAdminInquiry, requireAdmin } from "@/lib/api";
import { AnswerForm } from "./answer-form";

export const metadata: Metadata = { title: "문의 답변 | 북네스트" };

type Props = PageProps<"/admin/inquiries/[id]">;

export default function AdminInquiryPage({ params }: Props) {
  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <h1 className="mb-8 text-2xl font-bold">문의 답변</h1>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <InquiryDetail params={params} />
      </Suspense>
      <Link href="/admin/inquiries" className="mt-10 inline-block text-green-700 underline">
        문의 목록으로
      </Link>
    </main>
  );
}

async function InquiryDetail({ params }: { params: Props["params"] }) {
  await requireAdmin();
  const inquiry = await getAdminInquiry((await params).id);
  if (!inquiry) notFound();
  const { target } = inquiry;
  return (
    <>
      <InquiryContent
        inquiry={inquiry}
        rows={[["문의 회원", inquiry.nickname]]}
        targetLink={
          target?.kind === "BUYBACK" && (
            <Link href={`/admin/buybacks/${target.id}`} className="text-green-700 underline">
              첨부한 매입 신청 보기
            </Link>
          )
        }
      />
      {inquiry.status === "WAITING" && <AnswerForm id={inquiry.id} />}
    </>
  );
}
