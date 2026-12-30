"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";
import { won } from "@/components/book-card";
import { ErrorText, Field } from "@/components/field";
import { putJson } from "@/lib/post";
import { useReady } from "@/lib/use-ready";

export function BundleDiscountForm({ amount }: { amount: number | null }) {
  const router = useRouter();
  const ready = useReady();
  const [value, setValue] = useState(amount === null ? "" : String(amount));
  const [error, setError] = useState<string>();
  const [formError, setFormError] = useState<string>();
  const [pending, startTransition] = useTransition();

  function save(next: number | null) {
    setError(undefined);
    setFormError(undefined);
    startTransition(async () => {
      const result = await putJson("/api/users/me/bundle-discount", { amount: next });
      if (!result.ok) return setFormError(result.error.message);
      startTransition(() => router.refresh());
    });
  }

  // 서버도 같은 규칙으로 다시 검사한다.
  function submit(event: FormEvent) {
    event.preventDefault();
    const next = Number(value.trim());
    if (!/^\d+$/.test(value.trim()) || next < 500 || next > 10_000 || next % 100 !== 0) {
      return setError("할인 금액을 500원부터 10,000원까지 100원 단위로 입력해 주세요.");
    }
    save(next);
  }

  return (
    <form method="post" onSubmit={submit} noValidate className="space-y-4">
      <p role="status" className="rounded-md bg-green-50 p-4 font-medium break-keep">
        {amount === null ? "지금은 묶음 할인을 하지 않습니다." : `지금 2권 이상 함께 사면 ${won(amount)}을 할인합니다.`}
      </p>
      <Field
        name="amount"
        label="할인 금액 (원)"
        value={value}
        error={error}
        hint="500원부터 10,000원까지, 100원 단위"
        inputMode="numeric"
        autoComplete="off"
        maxLength={6}
        onChange={(_name, next) => {
          setValue(next);
          setError(undefined);
        }}
      />
      <ErrorText>{formError}</ErrorText>
      <button
        type="submit"
        disabled={!ready || pending}
        className="w-full rounded-md bg-green-700 px-4 py-3 font-medium text-white hover:bg-green-800 disabled:opacity-60"
      >
        {pending ? "저장하는 중..." : "저장"}
      </button>
      {amount !== null && (
        <button type="button" onClick={() => save(null)} disabled={!ready || pending} className="text-sm text-red-700 underline disabled:opacity-60">
          묶음 할인 해제
        </button>
      )}
    </form>
  );
}
