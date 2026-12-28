import type { Metadata } from "next";
import { Suspense } from "react";
import { getInquiryTargets } from "@/lib/api";
import { InquiryForm } from "../inquiry-form";

export const metadata: Metadata = { title: "문의하기 | 북네스트" };

export default function NewInquiryPage() {
  return (
    <main className="mx-auto max-w-lg px-6 py-12">
      <h1 className="mb-8 text-2xl font-bold">문의하기</h1>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <NewInquiry />
      </Suspense>
    </main>
  );
}

async function NewInquiry() {
  return <InquiryForm targets={await getInquiryTargets("/support/inquiries/new")} />;
}
