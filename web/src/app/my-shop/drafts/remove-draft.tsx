"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ErrorText } from "@/components/field";
import { deleteJson } from "@/lib/post";

export function RemoveDraft({ bookId, title }: { bookId: number; title: string }) {
  const router = useRouter();
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  function remove() {
    setError(undefined);
    startTransition(async () => {
      const result = await deleteJson(`/api/listing-drafts/${bookId}`, {});
      if (!result.ok) setError(result.error.message);
      startTransition(() => router.refresh());
    });
  }

  return (
    <div>
      <button
        type="button"
        onClick={remove}
        disabled={pending}
        aria-label={`${title} 목록에서 빼기`}
        className="text-red-700 underline disabled:opacity-60"
      >
        빼기
      </button>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
