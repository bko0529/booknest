"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ErrorText } from "@/components/field";
import { deleteJson } from "@/lib/post";

// 관리자에게만 보여준다. 서버도 관리자인지 다시 확인한다.
export function RemoveReview({ id, nickname }: { id: number; nickname: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();

  function remove() {
    if (!confirm(`${nickname}님의 리뷰를 삭제할까요?\n되돌릴 수 없고, 이 회원은 이 도서에 리뷰를 다시 쓸 수 없습니다.`)) return;
    setError(undefined);
    startTransition(async () => {
      const result = await deleteJson(`/api/admin/reviews/${id}`, {});
      if (result.ok) router.refresh();
      else setError(result.error.message);
    });
  }

  return (
    <div className="mt-2 text-sm">
      <button
        type="button"
        onClick={remove}
        disabled={pending}
        aria-label={`${nickname}님의 리뷰 삭제 (관리자)`}
        className="text-red-700 underline disabled:opacity-60"
      >
        관리자 삭제
      </button>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
