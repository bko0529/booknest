import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BuybackContent } from "@/components/buyback-content";
import { getAdminBuyback, requireAdmin } from "@/lib/api";
import { formatDate } from "@/lib/format-date";
import { InspectionForm, StartInspection } from "./inspection-form";

export const metadata: Metadata = { title: "매입 신청 검수 | 북네스트" };

type Props = PageProps<"/admin/buybacks/[id]">;

export default function AdminBuybackPage({ params }: Props) {
  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <h1 className="mb-8 text-2xl font-bold">매입 신청 검수</h1>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <Request params={params} />
      </Suspense>
      <Link href="/admin/buybacks" className="mt-10 inline-block text-green-700 underline">
        매입 신청 목록으로 돌아가기
      </Link>
    </main>
  );
}

async function Request({ params }: { params: Props["params"] }) {
  await requireAdmin();
  const request = await getAdminBuyback((await params).id);
  if (!request) notFound();
  const { id, status, replyDeadline } = request;
  return (
    <>
      <BuybackContent
        request={request}
        guide={status === "REPLY_WAIT" ? `회원이 ${formatDate(replyDeadline!)}까지 답하지 않으면 매입가가 바뀐 책을 반송합니다.` : undefined}
        rows={[["신청 회원", `${request.nickname} (${request.name}, ${request.phone ?? "전화번호 없음"})`]]}
      />
      {(status === "CONFIRMED" || status === "COMPLETED") && (
        <Link href="/admin/buyback-products" className="mt-6 block text-green-700 underline">
          매입한 책을 상품으로 등록하기
        </Link>
      )}
      {status === "PICKED_UP" && <StartInspection id={id} />}
      {status === "INSPECTING" && <InspectionForm id={id} items={request.items} />}
    </>
  );
}
