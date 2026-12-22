"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ErrorText } from "@/components/field";
import { postJson } from "@/lib/post";
import { useReady } from "@/lib/use-ready";

export function CancelButton({ orderId, itemId }: { orderId: number; itemId: string }) {
  const router = useRouter();
  const ready = useReady();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();

  function cancel() {
    setError(undefined);
    startTransition(async () => {
      const result = await postJson(`/api/order-items/${itemId}/cancel`, {});
      if (!result.ok) return setError(result.error.message);
      router.replace(`/my-page/orders/${orderId}`);
      router.refresh();
    });
  }

  return (
    <div className="mt-8 space-y-3">
      <ErrorText>{error}</ErrorText>
      <div className="flex gap-2">
        <Link
          href={`/my-page/orders/${orderId}`}
          className="flex-1 rounded-md border border-neutral-400 px-4 py-2 text-center font-medium hover:bg-neutral-100"
        >
          돌아가기
        </Link>
        <button
          type="button"
          onClick={cancel}
          disabled={!ready || pending}
          className="flex-1 rounded-md bg-green-700 px-4 py-2 font-medium text-white hover:bg-green-800 disabled:opacity-60"
        >
          {pending ? "취소하는 중..." : "구매 취소하기"}
        </button>
      </div>
    </div>
  );
}
