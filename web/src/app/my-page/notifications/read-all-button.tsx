"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ErrorText } from "@/components/field";
import { patchJson } from "@/lib/post";

export function ReadAllButton() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();

  function readAll() {
    setError(undefined);
    startTransition(async () => {
      const result = await patchJson("/api/notifications", {});
      if (result.ok) router.refresh();
      else setError(result.error.message);
    });
  }

  return (
    <div>
      <button
        type="button"
        onClick={readAll}
        disabled={pending}
        className="text-sm font-medium text-green-700 underline disabled:opacity-60"
      >
        모두 읽음으로 바꾸기
      </button>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
