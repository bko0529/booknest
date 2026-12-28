"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";
import { won } from "@/components/book-card";
import { ErrorText } from "@/components/field";
import type { BuybackDetail } from "@/lib/api";
import { judgedGrades } from "@/lib/labels";
import { postJson } from "@/lib/post";
import { useReady } from "@/lib/use-ready";

const RETURN_FEE = 2_500;

// 매입가가 낮아진 책마다 동의나 반송을 고른다 (FR-BB-07).
export function ReplyForm({ request }: { request: BuybackDetail }) {
  const router = useRouter();
  const ready = useReady();
  const [pending, startTransition] = useTransition();
  const [accepts, setAccepts] = useState<Record<number, boolean>>({});
  const [error, setError] = useState<string>();

  const changed = request.items.filter((item) => item.decision === "PENDING");
  const chosen = changed.every((item) => item.id in accepts);
  const bought = request.items.filter((item) => item.decision === "ACCEPTED" || accepts[item.id]);
  // 미리 보여주는 금액이다. 실제 금액은 서버에서 다시 계산한다.
  const amount = bought.reduce((sum, item) => sum + (item.finalPrice ?? 0), 0);
  const fee = bought.length < request.items.length ? Math.min(RETURN_FEE, amount) : 0;
  const isPoint = request.payoutMethod === "POINT";
  const payout = isPoint ? Math.floor(((amount - fee) * 110) / 100) : amount - fee;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!chosen) return setError("책마다 동의나 반송을 골라 주세요.");
    if (!confirm("이대로 보낼까요? 보낸 뒤에는 바꿀 수 없습니다.")) return;
    setError(undefined);
    startTransition(async () => {
      const items = changed.map((item) => ({ id: item.id, accept: accepts[item.id] }));
      const result = await postJson(`/api/buyback-requests/${request.id}/reply`, { items });
      if (!result.ok) setError(result.error.message);
      // 기한이 지났거나 이미 처리했어도 지금 상태를 다시 보여준다.
      router.refresh();
    });
  }

  return (
    <form onSubmit={submit} className="mt-10">
      <h2 className="mb-2 text-lg font-bold">변경된 매입가 확인</h2>
      <p className="mb-4 text-sm break-keep text-neutral-600">
        반송하는 책이 있으면 배송비 {won(RETURN_FEE)}을 매입 금액에서 한 번만 뺍니다. 매입 금액이 모자라도 더 받지
        않습니다. 매입 불가인 책은 반송합니다.
      </p>
      <div className="space-y-4">
        {changed.map((item) => (
          <fieldset key={item.id} disabled={pending} className="rounded-md border border-neutral-300 p-4 text-sm">
            <legend className="px-1 font-medium break-words">{item.title}</legend>
            <p className="mb-2">
              {won(item.expectedPrice)} → <strong>{won(item.finalPrice!)}</strong> (판정 등급{" "}
              {judgedGrades[item.judgedGrade!]})
            </p>
            <div className="flex flex-wrap gap-x-6 gap-y-2">
              {[true, false].map((accept) => (
                <label key={String(accept)} className="flex items-center gap-2">
                  <input
                    type="radio"
                    name={`item-${item.id}`}
                    checked={accepts[item.id] === accept}
                    onChange={() => {
                      setError(undefined);
                      setAccepts((current) => ({ ...current, [item.id]: accept }));
                    }}
                  />
                  {accept ? `${won(item.finalPrice!)}에 팔기` : "반송 받기"}
                </label>
              ))}
            </div>
          </fieldset>
        ))}
      </div>
      {chosen && (
        <p className="mt-4 font-medium break-keep">
          {bought.length === 0
            ? "모든 책을 반송합니다. 배송비는 받지 않습니다."
            : `매입 금액 ${won(amount)}${fee > 0 ? ` - 반송 배송비 ${won(fee)}` : ""} → ${isPoint ? "적립금" : "계좌 입금"} ${won(payout)}`}
        </p>
      )}
      <button
        type="submit"
        disabled={!ready || pending}
        className="mt-4 rounded-md bg-green-700 px-4 py-2 font-medium text-white hover:bg-green-800 disabled:opacity-60"
      >
        {pending ? "보내는 중..." : changed.length === 0 ? "반송 확인" : "선택한 내용 보내기"}
      </button>
      <ErrorText>{error}</ErrorText>
    </form>
  );
}
