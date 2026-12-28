"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ErrorText } from "@/components/field";
import { formatDate } from "@/lib/format-date";
import { postJson } from "@/lib/post";
import { useReady } from "@/lib/use-ready";

type Props = { id: number; nickname: string; restrictedUntil: string | null };

export function RestrictSeller({ id, nickname, restrictedUntil }: Props) {
  const router = useRouter();
  const ready = useReady();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();

  function restrict() {
    if (!confirm(`${nickname}님이 30일 동안 새로 판매 등록하지 못하게 할까요?`)) return;
    setError(undefined);
    startTransition(async () => {
      const result = await postJson(`/api/admin/disputes/${id}/restrict-seller`, {});
      if (!result.ok) setError(result.error.message);
      router.refresh();
    });
  }

  return (
    <section className="mt-8 border-t border-neutral-200 pt-6">
      <h2 className="mb-2 text-lg font-bold">판매 제한</h2>
      {restrictedUntil ? (
        <p className="text-sm break-keep">
          {nickname}님은 {formatDate(restrictedUntil)}까지 새로 판매 등록할 수 없습니다.
        </p>
      ) : (
        <>
          <p className="mb-4 text-sm break-keep text-neutral-600">
            판매 회원의 잘못이면 30일 동안 새 판매 등록을 막을 수 있습니다. 이미 판매 중인 상품은 그대로 판매합니다.
          </p>
          <button
            type="button"
            onClick={restrict}
            disabled={!ready || pending}
            className="rounded-md border border-red-700 px-4 py-2 font-medium text-red-700 hover:bg-red-50 disabled:opacity-60"
          >
            30일 판매 제한
          </button>
        </>
      )}
      <ErrorText>{error}</ErrorText>
    </section>
  );
}
