"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ErrorText } from "@/components/field";
import { deleteJson } from "@/lib/post";

export function DeleteInquiry({ id }: { id: number }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();

  function remove() {
    if (!confirm("문의를 삭제할까요?\n사진도 함께 지워지고 되돌릴 수 없습니다.")) return;
    setError(undefined);
    startTransition(async () => {
      const result = await deleteJson(`/api/inquiries/${id}`, {});
      startTransition(() => {
        if (result.ok) router.replace("/support/inquiries");
        else setError(result.error.message);
        // 그사이 답변이 등록됐으면 답변을 보여준다.
        router.refresh();
      });
    });
  }

  return (
    <div>
      <button type="button" onClick={remove} disabled={pending} className="font-medium text-red-700 underline disabled:opacity-60">
        {pending ? "삭제하는 중..." : "삭제"}
      </button>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
