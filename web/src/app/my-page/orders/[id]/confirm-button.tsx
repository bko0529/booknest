"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { won } from "@/components/book-card";
import { ErrorText } from "@/components/field";
import { postJson } from "@/lib/post";

type Props = { itemId: number; title: string; earnedPoint: number };

export function ConfirmButton({ itemId, title, earnedPoint }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();

  function confirmItem() {
    if (!confirm(`${title}\n구매확정할까요? 확정하면 반품이나 분쟁 신고를 할 수 없습니다.`)) return;
    setError(undefined);
    startTransition(async () => {
      const result = await postJson(`/api/order-items/${itemId}/confirm`, {});
      if (result.ok) router.refresh();
      else setError(result.error.message);
    });
  }

  return (
    <div className="mt-2 mb-1">
      <button
        type="button"
        onClick={confirmItem}
        disabled={pending}
        aria-label={`${title} 구매확정`}
        className="rounded-md bg-green-700 px-3 py-1.5 font-medium text-white hover:bg-green-800 disabled:opacity-60"
      >
        {pending ? "확정하는 중..." : "구매확정"}
      </button>
      {earnedPoint > 0 && <p className="mt-1 break-keep text-neutral-600">확정하면 적립금 {won(earnedPoint)}을 받습니다.</p>}
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
