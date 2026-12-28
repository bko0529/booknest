"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ErrorText } from "@/components/field";
import { postJson } from "@/lib/post";
import { useReady } from "@/lib/use-ready";

const button = "rounded-md px-4 py-2 font-medium disabled:opacity-60";

export function JudgeActions({ id, notReceived }: { id: number; notReceived: boolean }) {
  const router = useRouter();
  const ready = useReady();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();

  function judge(action: "refund" | "settle", question: string) {
    if (!confirm(`${question} 결정한 뒤에는 바꿀 수 없습니다.`)) return;
    setError(undefined);
    startTransition(async () => {
      const result = await postJson(`/api/admin/disputes/${id}/${action}`, {});
      if (!result.ok) setError(result.error.message);
      // 다른 관리자가 먼저 처리했어도 지금 상태를 다시 보여준다.
      router.refresh();
    });
  }

  return (
    <section className="mt-8 border-t border-neutral-200 pt-6">
      <h2 className="mb-2 text-lg font-bold">판정</h2>
      <ul className="mb-4 list-disc space-y-1 pl-5 text-sm break-keep text-neutral-600">
        <li>
          환불:{" "}
          {notReceived
            ? "받지 못한 상품이므로 반송 없이 바로 환불합니다."
            : "구매 회원이 7일 안에 상품을 돌려보내고, 판매 회원에게 도착하면 환불합니다."}
        </li>
        <li>정산: 거래 완료로 바꾸고 다음 날 판매 회원에게 판매 대금을 보냅니다.</li>
      </ul>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => judge("refund", "환불로 결정할까요?")}
          disabled={!ready || pending}
          className={`${button} bg-green-700 text-white hover:bg-green-800`}
        >
          환불로 결정
        </button>
        <button
          type="button"
          onClick={() => judge("settle", "정산으로 결정할까요?")}
          disabled={!ready || pending}
          className={`${button} border border-green-700 text-green-700 hover:bg-green-50`}
        >
          정산으로 결정
        </button>
      </div>
      <ErrorText>{error}</ErrorText>
    </section>
  );
}
