"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { ErrorText, Field } from "@/components/field";
import { postJson } from "@/lib/post";
import { useReady } from "@/lib/use-ready";

export function RestockForm({ bookId }: { bookId: number }) {
  const router = useRouter();
  const ready = useReady();
  const [quantity, setQuantity] = useState("");
  const [error, setError] = useState<string>();
  const [formError, setFormError] = useState<string>();
  const [message, setMessage] = useState<string>();
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setFormError(undefined);
    setMessage(undefined);
    const added = Number(quantity);
    if (!/^\d+$/.test(quantity.trim()) || added < 1) return setError("입고 수량을 1 이상의 숫자로 입력해 주세요.");

    setPending(true);
    const result = await postJson<{ stock: number }>(`/api/admin/books/${bookId}/restocks`, { quantity: added });
    setPending(false);
    if (!result.ok) return setFormError(result.error.message);
    setMessage(`${added.toLocaleString("ko-KR")}권을 입고했습니다. 지금 재고는 ${result.data.stock.toLocaleString("ko-KR")}권입니다.`);
    // 같은 수량을 실수로 두 번 넣지 않게 비운다.
    setQuantity("");
    router.refresh();
  }

  return (
    <form method="post" onSubmit={submit} noValidate className="mb-10 space-y-3 border-b border-neutral-200 pb-8">
      <Field
        name="quantity"
        label="입고 수량 (권)"
        value={quantity}
        error={error}
        hint="새로 들어온 수량만 입력하면 지금 재고에 더합니다."
        inputMode="numeric"
        autoComplete="off"
        onChange={(_name, value) => {
          setQuantity(value);
          setError(undefined);
        }}
      />
      <ErrorText>{formError}</ErrorText>
      <p role="status" className="text-sm text-green-700">
        {message}
      </p>
      <button
        type="submit"
        disabled={!ready || pending}
        className="w-full rounded-md border border-green-700 px-4 py-2 font-medium text-green-700 hover:bg-green-50 disabled:opacity-60"
      >
        {pending ? "입고하는 중..." : "입고"}
      </button>
    </form>
  );
}
