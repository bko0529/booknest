"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ErrorText } from "@/components/field";
import { readingStatuses } from "@/lib/labels";
import { postJson } from "@/lib/post";
import { useReady } from "@/lib/use-ready";

type Props = { isbn: string; title: string; onAdded?: () => void };

// 읽는 중이나 다 읽음으로 책장에 담고, 담은 책의 화면으로 간다.
export function AddButtons({ isbn, title, onAdded }: Props) {
  const router = useRouter();
  const ready = useReady();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();

  function add(status: keyof typeof readingStatuses) {
    setError(undefined);
    startTransition(async () => {
      const result = await postJson<{ bookId: number }>("/api/bookshelf-items", { isbn, status });
      if (!result.ok) return setError(result.error.message);
      startTransition(() => {
        onAdded?.();
        router.push(`/my-page/bookshelf/${result.data.bookId}`);
      });
    });
  }

  return (
    <>
      <div className="flex flex-wrap gap-2 text-sm">
        {(["READING", "DONE"] as const).map((status) => (
          <button
            key={status}
            type="button"
            onClick={() => add(status)}
            disabled={!ready || pending}
            aria-label={`${title} ${readingStatuses[status]}으로 담기`}
            className="rounded-md border border-green-700 px-4 py-2 font-medium text-green-700 hover:bg-green-50 disabled:opacity-60"
          >
            {readingStatuses[status]}으로 담기
          </button>
        ))}
      </div>
      <ErrorText>{error}</ErrorText>
    </>
  );
}
