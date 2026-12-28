import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getInquiryTargets, getMyInquiry } from "@/lib/api";
import { InquiryForm } from "../../inquiry-form";

export const metadata: Metadata = { title: "문의 수정 | 북네스트" };

type Props = PageProps<"/support/inquiries/[id]/edit">;

export default function EditInquiryPage({ params }: Props) {
  return (
    <main className="mx-auto max-w-lg px-6 py-12">
      <h1 className="mb-8 text-2xl font-bold">문의 수정</h1>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <EditInquiry params={params} />
      </Suspense>
    </main>
  );
}

async function EditInquiry({ params }: { params: Props["params"] }) {
  const { id } = await params;
  const path = `/support/inquiries/${id}/edit`;
  const [inquiry, targets] = await Promise.all([getMyInquiry(id, path), getInquiryTargets(path)]);
  if (!inquiry) notFound();
  if (inquiry.status !== "WAITING") {
    return (
      <p>
        답변이 등록된 문의는 수정할 수 없습니다.{" "}
        <Link href={`/support/inquiries/${inquiry.id}`} className="text-green-700 underline">
          답변 보기
        </Link>
      </p>
    );
  }
  // 저장한 내용이 바뀌면 폼을 새로 만든다.
  return <InquiryForm key={JSON.stringify(inquiry)} targets={targets} inquiry={inquiry} />;
}
