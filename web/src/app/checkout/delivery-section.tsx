"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { AddressForm } from "@/components/address-form";
import { ErrorText, Field } from "@/components/field";
import type { Address } from "@/lib/api";
import { formatPhone } from "@/lib/format-phone";
import { loginPath } from "@/lib/login-path";
import { getJson } from "@/lib/post";

const MAX_ADDRESSES = 5;
const buttonClass = "rounded-md border border-green-700 px-4 py-2 text-sm font-medium text-green-700 hover:bg-green-50";

export type Delivery = { addressId?: number; recipient: string; phone: string; deliveryMessage: string };

// 고른 배송지의 수령인과 연락처를 채운다.
export const fillDelivery = (address?: Address): Omit<Delivery, "deliveryMessage"> => ({
  addressId: address?.id,
  recipient: address?.recipient ?? "",
  phone: address ? formatPhone(address.phone) : "",
});

type Props = { path: string; initialAddresses: Address[]; delivery: Delivery; onChange: (changes: Partial<Delivery>) => void };

// 배송지를 고르고 수령인과 요청사항을 적는다 (FR-OR-04).
export function DeliverySection({ path, initialAddresses, delivery, onChange }: Props) {
  const router = useRouter();
  const [addresses, setAddresses] = useState(initialAddresses);
  const [open, setOpen] = useState<"list" | "form">();
  const [error, setError] = useState<string>();
  const selected = addresses.find((address) => address.id === delivery.addressId);

  function select(address: Address) {
    onChange(fillDelivery(address));
    setOpen(undefined);
  }

  // 새로 등록한 배송지를 바로 고른다.
  async function saved(newId?: number) {
    setOpen(undefined);
    setError(undefined);
    const result = await getJson<{ addresses: Address[] }>("/api/addresses");
    if (!result.ok) {
      if (result.error.code === "LOGIN_REQUIRED") router.push(loginPath(path));
      else setError(result.error.message);
      return;
    }
    setAddresses(result.data.addresses);
    const added = result.data.addresses.find((address) => address.id === newId);
    if (added) select(added);
  }

  return (
    <section>
      <h2 className="mb-3 text-lg font-bold">배송지</h2>
      <p role="status" className="mb-3 rounded-md bg-neutral-100 px-4 py-3 break-words">
        {selected
          ? `(${selected.zipcode}) ${selected.address} ${selected.addressDetail}`
          : addresses.length > 0
            ? "배송지를 선택해 주세요."
            : "등록한 배송지가 없습니다. 배송지를 등록해 주세요."}
      </p>
      <div className="flex flex-wrap gap-2">
        {addresses.length > 0 && (
          <button
            type="button"
            aria-expanded={open === "list"}
            onClick={() => setOpen(open === "list" ? undefined : "list")}
            className={buttonClass}
          >
            배송지 선택
          </button>
        )}
        {addresses.length < MAX_ADDRESSES && (
          <button
            type="button"
            aria-expanded={open === "form"}
            onClick={() => setOpen(open === "form" ? undefined : "form")}
            className={buttonClass}
          >
            배송지 등록
          </button>
        )}
      </div>
      {addresses.length >= MAX_ADDRESSES && (
        <p className="mt-2 text-sm text-neutral-600">
          배송지는 {MAX_ADDRESSES}개까지 등록할 수 있습니다. 새로 등록하려면 마이페이지에서 기존 배송지를 삭제해 주세요.
        </p>
      )}
      <ErrorText>{error}</ErrorText>

      {open === "list" && (
        <ul className="mt-4 divide-y divide-neutral-200 rounded-md border border-neutral-300">
          {addresses.map((address) => (
            <li key={address.id}>
              <button
                type="button"
                aria-pressed={address.id === delivery.addressId}
                onClick={() => select(address)}
                className="w-full px-4 py-3 text-left text-sm break-words hover:bg-green-50 aria-pressed:bg-green-50"
              >
                <span className="font-medium">
                  {address.recipient}
                  {address.isDefault && " (기본 배송지)"}
                </span>
                <span className="block">
                  ({address.zipcode}) {address.address} {address.addressDetail}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {open === "form" && (
        <div className="mt-4 rounded-md border border-neutral-300 p-4">
          <AddressForm
            path={path}
            first={addresses.length === 0}
            onSaved={saved}
            onCancel={() => setOpen(undefined)}
          />
        </div>
      )}

      {selected && (
        <div className="mt-5 space-y-4">
          {/* 배송지 등록 폼의 입력칸과 이름이 겹치지 않게 한다. */}
          <Field
            name="orderRecipient"
            label="수령인 이름"
            value={delivery.recipient}
            autoComplete="name"
            maxLength={50}
            onChange={(_name, recipient) => onChange({ recipient })}
          />
          <Field
            name="orderPhone"
            label="연락처"
            type="tel"
            value={delivery.phone}
            autoComplete="tel"
            maxLength={20}
            onChange={(_name, phone) => onChange({ phone })}
          />
          <Field
            name="deliveryMessage"
            label="배송 요청사항 (선택)"
            value={delivery.deliveryMessage}
            hint={`${delivery.deliveryMessage.length}/50자`}
            autoComplete="off"
            maxLength={50}
            onChange={(_name, deliveryMessage) => onChange({ deliveryMessage })}
          />
        </div>
      )}
    </section>
  );
}
