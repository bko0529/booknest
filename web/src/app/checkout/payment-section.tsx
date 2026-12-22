"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { won } from "@/components/book-card";
import { ErrorText } from "@/components/field";
import type { Order, OrderPreview } from "@/lib/api";
import { loginPath } from "@/lib/login-path";
import { type ApiError, postJson } from "@/lib/post";
import { useReady } from "@/lib/use-ready";
import type { Delivery } from "./delivery-section";
import { PaymentWindow } from "./payment-window";

type Props = { path: string; preview: OrderPreview; delivery: Delivery };

// 결제 대기 주문을 만들고 결제창을 연다. 금액은 서버가 다시 계산한다 (FR-OR-09).
export function PaymentSection({ path, preview, delivery }: Props) {
  const ready = useReady();
  const router = useRouter();
  const [order, setOrder] = useState<Order>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  function fail({ code, message }: ApiError) {
    if (code === "LOGIN_REQUIRED") router.push(loginPath(path));
    else setError(message);
  }

  function finish({ id }: Order) {
    setOrder(undefined);
    router.replace(`/checkout/complete?order=${id}`);
  }

  async function start() {
    if (delivery.addressId === undefined) return setError("배송지를 선택해 주세요.");
    setError(undefined);
    setPending(true);
    const items = preview.groups
      .flatMap((group) => group.items)
      .map(({ productId, quantity }) => ({ productId, quantity }));
    const result = await postJson<Order>("/api/orders", { ...delivery, items, point: preview.pointUsed });
    setPending(false);
    if (!result.ok) fail(result.error);
    // 적립금으로 모두 냈으면 결제창 없이 끝난다.
    else if (result.data.status === "PAID") finish(result.data);
    else setOrder(result.data);
  }

  return (
    <div className="mt-5">
      <ErrorText>{error}</ErrorText>
      <button
        type="button"
        onClick={start}
        disabled={!ready || pending}
        className="mt-2 w-full rounded-md bg-green-700 px-4 py-3 text-base font-medium text-white hover:bg-green-800 disabled:opacity-60"
      >
        {won(preview.payAmount)} 결제하기
      </button>
      {order && (
        <PaymentWindow
          order={order}
          onPaid={finish}
          onClosed={(reason) => {
            setOrder(undefined);
            fail(reason);
          }}
        />
      )}
    </div>
  );
}
