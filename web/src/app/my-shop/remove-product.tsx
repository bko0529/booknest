"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ErrorText } from "@/components/field";
import { deleteJson } from "@/lib/post";

export function RemoveProduct({ id, title }: { id: number; title: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();

  function remove() {
    if (!confirm(`「${title}」 상품을 삭제할까요?\n사진도 함께 지워지고 되돌릴 수 없습니다.`)) return;
    setError(undefined);
    startTransition(async () => {
      const result = await deleteJson(`/api/member-products/${id}`, {});
      if (!result.ok) setError(result.error.message);
      // 그사이 상태가 바뀌었을 수 있으므로 실패해도 목록을 새로 받는다.
      startTransition(() => router.refresh());
    });
  }

  return (
    <div>
      <button
        type="button"
        onClick={remove}
        disabled={pending}
        aria-label={`${title} 삭제`}
        className="text-red-700 underline disabled:opacity-60"
      >
        삭제
      </button>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
