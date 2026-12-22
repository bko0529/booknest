import type { Metadata } from "next";
import { Suspense } from "react";
import { getCategories, requireAdmin } from "@/lib/api";
import { RegisterBook } from "./register-book";

export const metadata: Metadata = { title: "도서 등록 | 북네스트" };

export default function NewBookPage() {
  return (
    <main className="mx-auto max-w-lg px-6 py-12">
      <h1 className="mb-8 text-2xl font-bold">도서 등록</h1>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <AdminOnly />
      </Suspense>
    </main>
  );
}

async function AdminOnly() {
  await requireAdmin();
  return <RegisterBook categories={await getCategories()} />;
}
