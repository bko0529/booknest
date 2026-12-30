"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ErrorText } from "@/components/field";
import { deleteJson } from "@/lib/post";

export function RemoveBook({ bookId, title, noteCount }: { bookId: number; title: string; noteCount: number }) {
  const router = useRouter();
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  function remove() {
    const notes = noteCount > 0 ? `독서 기록 ${noteCount}개도 함께 삭제되고` : "이 책에 쓴 독서 기록도 함께 삭제되고";
    if (!confirm(`「${title}」 책을 책장에서 뺄까요?\n${notes} 되돌릴 수 없습니다.`)) return;
    setError(undefined);
    startTransition(async () => {
      const result = await deleteJson(`/api/bookshelf-items/${bookId}`, {});
      if (!result.ok) return setError(result.error.message);
      startTransition(() => router.replace("/my-page/bookshelf"));
    });
  }

  return (
    <>
      <button type="button" onClick={remove} disabled={pending} className="text-red-700 underline disabled:opacity-60">
        책장에서 빼기
      </button>
      <ErrorText>{error}</ErrorText>
    </>
  );
}
