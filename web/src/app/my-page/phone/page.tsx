import type { Metadata } from "next";
import { Suspense } from "react";
import { requireMe } from "@/lib/api";
import { PhoneForm } from "./phone-form";

export const metadata: Metadata = { title: "전화번호 변경 | 북네스트" };

export default function PhonePage() {
  return (
    <main className="mx-auto max-w-lg px-6 py-12">
      <h1 className="mb-8 text-2xl font-bold">전화번호 변경</h1>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <LoggedIn />
      </Suspense>
    </main>
  );
}

async function LoggedIn() {
  await requireMe();
  return <PhoneForm />;
}
