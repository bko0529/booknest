"use client";

import { AddressPicker } from "@/components/address-picker";
import { Field } from "@/components/field";
import type { Address } from "@/lib/api";
import { formatPhone } from "@/lib/format-phone";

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
  return (
    <div>
      <AddressPicker
        title="배송지"
        path={path}
        initialAddresses={initialAddresses}
        selectedId={delivery.addressId}
        onSelect={(address) => onChange(fillDelivery(address))}
      />
      {delivery.addressId !== undefined && (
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
    </div>
  );
}
