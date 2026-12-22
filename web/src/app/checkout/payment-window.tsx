"use client";

import { type FormEvent, useEffect, useRef, useState } from "react";
import { won } from "@/components/book-card";
import { ErrorText } from "@/components/field";
import type { Order } from "@/lib/api";
import { type ApiError, postJson } from "@/lib/post";

const methods = [
  { value: "card", label: "신용카드" },
  { value: "transfer", label: "계좌이체" },
  { value: "reject", label: "결제 실패해 보기" },
];

type Props = { order: Order; onPaid: (order: Order) => void; onClosed: (reason: ApiError) => void };

// 결제사가 보여줄 결제창을 흉내 낸다. 실제 결제사를 연결하면 이 창을 결제사의 창으로 바꾼다.
export function PaymentWindow({ order, onPaid, onClosed }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [method, setMethod] = useState("card");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  async function pay(event: FormEvent) {
    event.preventDefault();
    setError(undefined);
    setPending(true);
    const paymentKey = `mock-${method}-${order.orderNo}`;
    const result = await postJson<Order>(`/api/orders/${order.id}/pay`, { paymentKey });
    setPending(false);
    if (result.ok) onPaid(result.data);
    // 결제 결과를 알 수 없으면 창을 닫지 않는다. 다시 눌러도 한 번만 결제된다.
    else if (["UNKNOWN", "PAYMENT_IN_PROGRESS"].includes(result.error.code)) setError(result.error.message);
    else onClosed(result.error);
  }

  async function cancel() {
    setError(undefined);
    setPending(true);
    const result = await postJson<null>(`/api/orders/${order.id}/cancel-payment`, {});
    setPending(false);
    if (result.ok) onClosed({ code: "CANCELED", message: "결제를 취소했습니다." });
    else if (result.error.code === "ALREADY_PAID") onPaid(order);
    else if (result.error.code === "LOGIN_REQUIRED") onClosed(result.error);
    else setError(result.error.message);
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="payment-title"
      onCancel={(event) => {
        // Esc 키를 눌러도 취소로 처리한다.
        event.preventDefault();
        if (!pending) cancel();
      }}
      className="m-auto w-[min(24rem,calc(100%-2rem))] rounded-md p-6 backdrop:bg-black/50"
    >
      <form onSubmit={pay}>
        <h2 id="payment-title" className="text-lg font-bold">
          테스트 결제
        </h2>
        <p className="mt-1 text-sm text-neutral-600">연습용 결제창입니다. 실제 돈은 나가지 않습니다.</p>
        <p className="mt-4 text-2xl font-bold">{won(order.payAmount)}</p>
        <p className="mt-1 text-sm break-all text-neutral-600">주문번호 {order.orderNo}</p>
        <fieldset disabled={pending} className="mt-5 space-y-2">
          <legend className="mb-2 text-sm font-medium">결제 수단</legend>
          {methods.map(({ value, label }) => (
            <label key={value} className="flex items-center gap-2">
              <input
                type="radio"
                name="method"
                value={value}
                checked={method === value}
                onChange={() => setMethod(value)}
                className="accent-green-700"
              />
              {label}
            </label>
          ))}
        </fieldset>
        <p className="mt-4 text-sm text-neutral-600">10분 안에 결제하지 않으면 주문이 취소됩니다.</p>
        <ErrorText>{error}</ErrorText>
        <div className="mt-5 flex gap-2">
          <button
            type="button"
            onClick={cancel}
            disabled={pending}
            className="flex-1 rounded-md border border-neutral-400 px-4 py-2 font-medium hover:bg-neutral-100 disabled:opacity-60"
          >
            취소
          </button>
          <button
            type="submit"
            disabled={pending}
            className="flex-1 rounded-md bg-green-700 px-4 py-2 font-medium text-white hover:bg-green-800 disabled:opacity-60"
          >
            결제하기
          </button>
        </div>
      </form>
    </dialog>
  );
}
