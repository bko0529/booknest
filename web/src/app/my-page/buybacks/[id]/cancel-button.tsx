"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ErrorText } from "@/components/field";
import { postJson } from "@/lib/post";

export function CancelButton({ id }: { id: number }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();

  function cancel() {
    if (!confirm("매입 신청을 취소할까요? 택배 수거도 함께 취소합니다.")) return;
    setError(undefined);
    startTransition(async () => {
      const result = await postJson(`/api/buyback-requests/${id}/cancel`, {});
      if (result.ok) router.refresh();
      else setError(result.error.message);
    });
  }

  return (
    <div className="mt-6">
      <button
        type="button"
        onClick={cancel}
        disabled={pending}
        className="rounded-md border border-red-700 px-4 py-2 font-medium text-red-700 hover:bg-red-50 disabled:opacity-60"
      >
        {pending ? "취소하는 중..." : "매입 신청 취소"}
      </button>
      <p className="mt-2 text-sm break-keep text-neutral-600">책을 수거한 뒤에는 취소할 수 없습니다.</p>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
