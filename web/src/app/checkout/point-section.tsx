"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { won } from "@/components/book-card";
import { Field } from "@/components/field";
import type { OrderPreview } from "@/lib/api";
import { loginPath } from "@/lib/login-path";
import { getJson } from "@/lib/post";
import { useReady } from "@/lib/use-ready";

type Props = { items: string; path: string; preview: OrderPreview; onChange: (preview: OrderPreview) => void };

// 쓸 수 있는 금액인지와 결제 금액은 서버가 계산한다. 쓸 수 없으면 앞서 적용한 금액을 그대로 둔다.
export function PointSection({ items, path, preview, onChange }: Props) {
  const ready = useReady();
  const router = useRouter();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  async function apply(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(undefined);
    // 빈칸은 쓰지 않는 것으로 본다. 1,000처럼 쉼표를 넣어도 된다.
    const point = value.replace(/[\s,]/g, "") || "0";
    const result = await getJson<OrderPreview>(`/api/order-previews?${new URLSearchParams({ items, point })}`);
    setPending(false);
    if (result.ok) onChange(result.data);
    else if (result.error.code === "LOGIN_REQUIRED") router.push(loginPath(path));
    else setError(result.error.message);
  }

  return (
    <section>
      <h2 className="mb-3 text-lg font-bold">적립금</h2>
      <form onSubmit={apply} noValidate className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <Field
            name="point"
            label={`사용할 적립금 (보유 ${won(preview.pointBalance)})`}
            value={value}
            error={error}
            hint="1,000원 이상부터 100원 단위로 쓸 수 있습니다. 배송비에는 쓸 수 없습니다."
            inputMode="numeric"
            autoComplete="off"
            maxLength={11}
            onChange={(_name, next) => {
              setValue(next);
              setError(undefined);
            }}
          />
        </div>
        <button
          type="submit"
          disabled={!ready || pending}
          className="mt-6 shrink-0 rounded-md border border-green-700 px-4 py-2 font-medium text-green-700 hover:bg-green-50 disabled:opacity-60"
        >
          적용
        </button>
      </form>
      <p role="status" className="mt-2 text-sm">
        {preview.pointUsed > 0 && `적립금 ${won(preview.pointUsed)}을 사용합니다.`}
      </p>
    </section>
  );
}
