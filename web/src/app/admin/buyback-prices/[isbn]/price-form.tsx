"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";
import { ErrorText, Field } from "@/components/field";
import type { GradePrices } from "@/lib/api";
import { grades } from "@/lib/labels";
import { putJson } from "@/lib/post";
import { useDone } from "@/lib/use-done";
import { useReady } from "@/lib/use-ready";

const gradeKeys = ["BEST", "GOOD", "FAIR"] as const;
type Grade = (typeof gradeKeys)[number];
type Errors = Partial<Record<Grade | "form", string>>;

// 서버도 같은 규칙으로 다시 검사한다.
function check(values: Record<Grade, string>, listPrice: number): Errors {
  const errors: Errors = {};
  let better: number | null = null;
  for (const grade of gradeKeys) {
    const value = values[grade].trim();
    if (!value) continue;
    const price = Number(value);
    if (!/^\d+$/.test(value) || price < 1) errors[grade] = "1 이상의 숫자로 입력해 주세요.";
    else if (price > listPrice) errors[grade] = "정가보다 높을 수 없습니다.";
    else if (better !== null && price > better) errors[grade] = "더 좋은 등급의 매입가보다 높을 수 없습니다.";
    else better = price;
  }
  return errors;
}

export function PriceForm({ isbn, listPrice, prices }: { isbn: string; listPrice: number; prices: GradePrices }) {
  const router = useRouter();
  const ready = useReady();
  const [pending, startTransition] = useTransition();
  const [values, setValues] = useState<Record<Grade, string>>({
    BEST: prices.BEST?.toString() ?? "",
    GOOD: prices.GOOD?.toString() ?? "",
    FAIR: prices.FAIR?.toString() ?? "",
  });
  const [errors, setErrors] = useState<Errors>({});
  const [done, setDone] = useDone();

  function submit(event: FormEvent) {
    event.preventDefault();
    setDone("");
    const found = check(values, listPrice);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    const toPrice = (value: string) => (value.trim() ? Number(value) : null);
    startTransition(async () => {
      const result = await putJson(`/api/admin/buyback-prices/${isbn}`, {
        BEST: toPrice(values.BEST),
        GOOD: toPrice(values.GOOD),
        FAIR: toPrice(values.FAIR),
      });
      if (!result.ok) return setErrors({ form: result.error.message });
      setDone("매입가를 저장했습니다. 지금부터 접수되는 매입 신청에 적용합니다.");
      router.refresh();
    });
  }

  return (
    <form method="post" onSubmit={submit} noValidate className="mt-8 space-y-4">
      <p className="text-sm break-keep text-neutral-600">비워 둔 등급은 매입하지 않습니다. 모두 비우면 매입 불가 도서가 됩니다.</p>
      {gradeKeys.map((grade) => (
        <Field
          key={grade}
          name={grade}
          label={`${grades[grade]} 매입가 (원)`}
          value={values[grade]}
          error={errors[grade]}
          inputMode="numeric"
          autoComplete="off"
          maxLength={8}
          onChange={(name, value) => {
            setValues((prev) => ({ ...prev, [name]: value }));
            setErrors({});
            setDone("");
          }}
        />
      ))}
      <ErrorText>{errors.form}</ErrorText>
      <p role="status" className="text-sm text-green-700">
        {done}
      </p>
      <button
        type="submit"
        disabled={!ready || pending}
        className="w-full rounded-md bg-green-700 px-4 py-3 font-medium text-white hover:bg-green-800 disabled:opacity-60"
      >
        {pending ? "저장하는 중..." : "저장"}
      </button>
    </form>
  );
}
