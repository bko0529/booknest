"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";
import { ErrorText, Field, Select } from "@/components/field";
import type { WaitingDelivery } from "@/lib/api";
import { formatDate } from "@/lib/format-date";
import { formatPhone } from "@/lib/format-phone";
import { grades, orderStatuses, productTypes } from "@/lib/labels";
import { type ApiResult, postJson } from "@/lib/post";
import { useReady } from "@/lib/use-ready";

// apiPath가 "/api/admin/deliveries"이면 북네스트의 배송, "/api/deliveries"이면 판매 회원의 배송이다.
export type DeliveryApiPath = "/api/admin/deliveries" | "/api/deliveries";
type Props = {
  delivery: WaitingDelivery;
  carriers: string[];
  apiPath: DeliveryApiPath;
  onDone: (message: string) => void;
};

export function DeliveryCard({ delivery, carriers, apiPath, onDone }: Props) {
  const { id, status, orderNo, shipDeadline } = delivery;
  const router = useRouter();
  const ready = useReady();
  const [carrier, setCarrier] = useState("");
  const [trackingNo, setTrackingNo] = useState("");
  const [errors, setErrors] = useState<{ carrier?: string; trackingNo?: string; form?: string }>({});
  const [pending, startTransition] = useTransition();

  function send(request: () => Promise<ApiResult<null>>, message: string) {
    setErrors({});
    startTransition(async () => {
      const result = await request();
      if (!result.ok) {
        setErrors({ form: result.error.message });
        // 취소된 상품을 목록에서 빼고 다시 보여준다.
        if (result.error.code === "ITEMS_CHANGED") router.refresh();
        return;
      }
      onDone(message);
      router.refresh();
    });
  }

  const prepare = () =>
    send(() => postJson(`${apiPath}/${id}/prepare`, {}), `주문번호 ${orderNo}의 상품 준비를 시작했습니다.`);

  function ship(event: FormEvent) {
    event.preventDefault();
    const found = {
      carrier: carrier ? undefined : "택배사를 선택해 주세요.",
      trackingNo: /^\d{10,14}$/.test(trackingNo.replace(/[\s-]/g, ""))
        ? undefined
        : "송장번호를 숫자 10~14자리로 입력해 주세요.",
    };
    if (found.carrier || found.trackingNo) return setErrors(found);
    send(
      () => postJson(`${apiPath}/${id}/ship`, { carrier, trackingNo, itemIds: delivery.items.map((item) => item.id) }),
      `주문번호 ${orderNo}의 발송 처리를 마쳤습니다. (${carrier} ${trackingNo.trim()})`,
    );
  }

  return (
    <li className="rounded-md border border-neutral-300 p-5">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div>
          <h2 className="font-bold break-all">주문번호 {orderNo}</h2>
          <p className="text-sm text-neutral-600">주문일 {formatDate(delivery.orderedAt)}</p>
        </div>
        <p className="text-sm font-bold text-green-700">
          {shipDeadline ? `${formatDate(shipDeadline)}까지 발송` : orderStatuses[status]}
        </p>
      </div>
      <ul className="my-4 space-y-1 border-y border-neutral-200 py-3 text-sm">
        {delivery.items.map((item) => (
          <li key={item.id} className="flex justify-between gap-4">
            <span className="min-w-0 break-words">
              {item.title}{" "}
              <span className="text-neutral-600">
                ({productTypes[item.type]}
                {item.grade && `, 등급 ${grades[item.grade]}`})
              </span>
            </span>
            <span className="shrink-0 font-bold">{item.quantity}개</span>
          </li>
        ))}
      </ul>
      <address className="text-sm break-words not-italic">
        {delivery.recipient} · {formatPhone(delivery.phone)}
        <br />({delivery.zipcode}) {delivery.address}
        {delivery.deliveryMessage && (
          <>
            <br />
            요청사항: {delivery.deliveryMessage}
          </>
        )}
      </address>
      <form method="post" onSubmit={ship} noValidate className="mt-4 space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Select
            name={`carrier-${id}`}
            label="택배사"
            value={carrier}
            error={errors.carrier}
            options={carriers.map((name) => ({ value: name, label: name }))}
            onChange={(_name, value) => {
              setCarrier(value);
              setErrors((prev) => ({ ...prev, carrier: undefined }));
            }}
          />
          <Field
            name={`tracking-${id}`}
            label="송장번호"
            value={trackingNo}
            error={errors.trackingNo}
            inputMode="numeric"
            autoComplete="off"
            maxLength={20}
            onChange={(_name, value) => {
              setTrackingNo(value);
              setErrors((prev) => ({ ...prev, trackingNo: undefined }));
            }}
          />
        </div>
        <ErrorText>{errors.form}</ErrorText>
        <div className="flex flex-wrap gap-2">
          {apiPath === "/api/admin/deliveries" && status === "READY" && (
            <button
              type="button"
              onClick={prepare}
              disabled={!ready || pending}
              className="rounded-md border border-green-700 px-4 py-2 font-medium text-green-700 hover:bg-green-50 disabled:opacity-60"
            >
              상품 준비 시작
            </button>
          )}
          <button
            type="submit"
            disabled={!ready || pending}
            className="rounded-md bg-green-700 px-4 py-2 font-medium text-white hover:bg-green-800 disabled:opacity-60"
          >
            발송 처리
          </button>
        </div>
      </form>
    </li>
  );
}
