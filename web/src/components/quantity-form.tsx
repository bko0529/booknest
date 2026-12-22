"use client";

import { type FormEvent, useState } from "react";
import { useReady } from "@/lib/use-ready";

type Props = {
  title: string;
  initial: number;
  buttonText: string;
  pending: boolean;
  onSubmit: (quantity: number) => void;
};

// 새 책의 수량을 입력하는 칸. 수량이 맞는지는 서버가 확인한다.
export function QuantityForm({ title, initial, buttonText, pending, onSubmit }: Props) {
  const ready = useReady();
  const [value, setValue] = useState(String(initial));

  function submit(event: FormEvent) {
    event.preventDefault();
    onSubmit(Number(value));
  }

  return (
    <form onSubmit={submit} noValidate className="flex items-center gap-2">
      <input
        type="number"
        min={1}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        aria-label={`${title} 수량`}
        className="w-16 rounded-md border border-neutral-300 px-2 py-1.5"
      />
      <button
        type="submit"
        disabled={!ready || pending}
        className="rounded-md border border-green-700 px-3 py-1.5 font-medium text-green-700 hover:bg-green-50 disabled:opacity-60"
      >
        {buttonText}
      </button>
    </form>
  );
}
