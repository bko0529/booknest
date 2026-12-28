import type { Metadata } from "next";
import { Suspense } from "react";
import { getFaqs, requireAdmin } from "@/lib/api";
import { AddFaq, FaqItem } from "./faq-editor";

export const metadata: Metadata = { title: "자주 묻는 질문 관리 | 북네스트" };

export default function AdminFaqsPage() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <h1 className="mb-8 text-2xl font-bold">자주 묻는 질문 관리</h1>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <Faqs />
      </Suspense>
    </main>
  );
}

async function Faqs() {
  await requireAdmin();
  const faqs = await getFaqs();
  return (
    <>
      <AddFaq />
      <h2 className="mt-12 mb-4 text-lg font-bold">등록한 질문 ({faqs.length}개)</h2>
      {faqs.length === 0 && <p className="text-neutral-600">등록한 질문이 없습니다.</p>}
      <ul className="space-y-4">
        {faqs.map((faq) => (
          <FaqItem key={faq.id} faq={faq} />
        ))}
      </ul>
    </>
  );
}
