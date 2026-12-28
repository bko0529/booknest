"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Address } from "@/lib/api";
import { loginPath } from "@/lib/login-path";
import { getJson } from "@/lib/post";
import { AddressForm } from "./address-form";
import { ErrorText } from "./field";

const MAX_ADDRESSES = 5;
const buttonClass = "rounded-md border border-green-700 px-4 py-2 text-sm font-medium text-green-700 hover:bg-green-50";

type Props = {
  title: string;
  path: string;
  initialAddresses: Address[];
  selectedId?: number;
  onSelect: (address: Address) => void;
};

// 내 배송지 중 하나를 고르거나 새로 등록해서 고른다.
export function AddressPicker({ title, path, initialAddresses, selectedId, onSelect }: Props) {
  const router = useRouter();
  const [addresses, setAddresses] = useState(initialAddresses);
  const [open, setOpen] = useState<"list" | "form">();
  const [error, setError] = useState<string>();
  const selected = addresses.find((address) => address.id === selectedId);

  function select(address: Address) {
    onSelect(address);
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
      <h2 className="mb-3 text-lg font-bold">{title}</h2>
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
                aria-pressed={address.id === selectedId}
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
    </section>
  );
}
