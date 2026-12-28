"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ErrorText } from "@/components/field";
import { deleteJson } from "@/lib/post";

export function RemoveQuestion({ id, byAdmin }: { id: number; byAdmin: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();

  function remove() {
    if (!confirm(byAdmin ? "이 질문을 답변과 함께 삭제할까요?\n되돌릴 수 없습니다." : "이 질문을 삭제할까요?")) return;
    setError(undefined);
    startTransition(async () => {
      const result = await deleteJson(byAdmin ? `/api/admin/product-questions/${id}` : `/api/product-questions/${id}`, {});
      if (result.ok) router.refresh();
      else setError(result.error.message);
    });
  }

  return (
    <div className="mt-2 text-sm">
      <button type="button" onClick={remove} disabled={pending} className="text-red-700 underline disabled:opacity-60">
        {byAdmin ? "관리자 삭제" : "질문 삭제"}
      </button>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
