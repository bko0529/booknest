"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ErrorText } from "@/components/field";
import { postJson } from "@/lib/post";

export function AnswerOffer({ id, name }: { id: number; name: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();

  function answer(action: "accept" | "reject") {
    if (!confirm(`${name}을 ${action === "accept" ? "수락" : "거절"}할까요?\n답한 뒤에는 바꿀 수 없습니다.`)) return;
    setError(undefined);
    startTransition(async () => {
      const result = await postJson(`/api/price-offers/${id}/${action}`, {});
      if (!result.ok) setError(result.error.message);
      // 그사이 만료됐을 수 있으므로 실패해도 목록을 새로 받는다.
      startTransition(() => router.refresh());
    });
  }

  return (
    <div className="mt-2">
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => answer("accept")}
          disabled={pending}
          aria-label={`${name} 수락`}
          className="rounded-md bg-green-700 px-4 py-1.5 font-medium text-white hover:bg-green-800 disabled:opacity-60"
        >
          수락
        </button>
        <button
          type="button"
          onClick={() => answer("reject")}
          disabled={pending}
          aria-label={`${name} 거절`}
          className="rounded-md border border-neutral-400 px-4 py-1.5 font-medium hover:bg-neutral-100 disabled:opacity-60"
        >
          거절
        </button>
      </div>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
