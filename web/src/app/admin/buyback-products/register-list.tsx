"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";
import { won } from "@/components/book-card";
import { BookCover } from "@/components/book-cover";
import { Field } from "@/components/field";
import type { WaitingItem } from "@/lib/api";
import { grades } from "@/lib/labels";
import { postJson } from "@/lib/post";
import { useDone } from "@/lib/use-done";
import { useReady } from "@/lib/use-ready";

// 등록한 책은 목록에서 사라지므로 완료 안내는 목록 위에 보여준다.
export function RegisterList({ items }: { items: WaitingItem[] }) {
  const [done, setDone] = useDone();
  return (
    <>
      <p role="status" className="text-sm text-green-700 not-empty:mb-4">
        {done}
      </p>
      <ul className="space-y-4">
        {items.map((item) => (
          <RegisterCard key={item.id} item={item} onDone={setDone} />
        ))}
      </ul>
    </>
  );
}

function RegisterCard({ item, onDone }: { item: WaitingItem; onDone: (message: string) => void }) {
  const router = useRouter();
  const ready = useReady();
  const [pending, startTransition] = useTransition();
  const [price, setPrice] = useState("");
  const [error, setError] = useState<string>();
  const limit = item.newPrice ?? item.listPrice;
  const name = `price-${item.id}`;

  function submit(event: FormEvent) {
    event.preventDefault();
    onDone("");
    const value = price.trim();
    // 서버도 같은 규칙으로 다시 검사한다.
    if (!/^\d+$/.test(value) || Number(value) < 1) return setError("1 이상의 숫자로 입력해 주세요.");
    if (Number(value) >= limit) return setError(`${won(limit)}보다 낮아야 합니다.`);
    setError(undefined);
    startTransition(async () => {
      const result = await postJson<{ id: number }>("/api/admin/buyback-products", { itemId: item.id, price: Number(value) });
      if (result.ok) onDone(`「${item.title}」을(를) ${won(Number(value))}에 등록했습니다. 상품번호 ${result.data.id}`);
      else setError(result.error.message);
      router.refresh();
    });
  }

  return (
    <li className="flex gap-4 rounded-md border border-neutral-300 p-5 text-sm">
      <div className="w-16 shrink-0">
        <BookCover url={item.coverUrl} />
      </div>
      <div className="min-w-0 flex-1">
        <h2 className="text-base font-bold break-words">{item.title}</h2>
        <p className="text-neutral-600">ISBN {item.isbn}</p>
        <p>
          판정 등급 {grades[item.grade]} · 매입가 {won(item.boughtPrice)}
        </p>
        <p className="break-keep">
          정가 {won(item.listPrice)} · {item.newPrice === null ? "판매 중인 새 책 없음" : `새 책 ${won(item.newPrice)}`}
        </p>
        <p>
          <Link href={`/admin/buybacks/${item.requestId}`} className="break-all text-green-700 underline">
            신청번호 {item.requestNo}
          </Link>
        </p>
        <form onSubmit={submit} noValidate className="mt-3 flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <Field
              name={name}
              label="판매가 (원)"
              value={price}
              error={error}
              hint={`${won(limit)}보다 낮게`}
              inputMode="numeric"
              autoComplete="off"
              maxLength={8}
              onChange={(_, value) => {
                setPrice(value);
                setError(undefined);
              }}
            />
          </div>
          <button
            type="submit"
            disabled={!ready || pending}
            aria-label={`${item.title} 등록`}
            className="mt-6 shrink-0 rounded-md bg-green-700 px-4 py-2 font-medium text-white hover:bg-green-800 disabled:opacity-60"
          >
            {pending ? "등록 중..." : "등록"}
          </button>
        </form>
      </div>
    </li>
  );
}
