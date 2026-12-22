"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { AddressForm } from "@/components/address-form";
import { ErrorText } from "@/components/field";
import type { Address } from "@/lib/api";
import { formatPhone } from "@/lib/format-phone";
import { loginPath } from "@/lib/login-path";
import { deleteJson } from "@/lib/post";

const MAX_ADDRESSES = 5;
const PATH = "/my-page/addresses";

export function AddressBook({ addresses }: { addresses: Address[] }) {
  const router = useRouter();
  // 열어 둔 폼. "new"이면 등록하고, 숫자이면 그 배송지를 수정한다.
  const [editing, setEditing] = useState<"new" | number>();
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  function open(target: "new" | number) {
    setError(undefined);
    setEditing(target);
  }

  function saved() {
    setEditing(undefined);
    router.refresh();
  }

  function remove(address: Address) {
    if (!confirm(`${address.recipient}님의 배송지를 삭제할까요?\n${address.address} ${address.addressDetail}`)) return;
    setError(undefined);
    startTransition(async () => {
      const result = await deleteJson(`/api/addresses/${address.id}`, {});
      if (result.ok) router.refresh();
      else if (result.error.code === "LOGIN_REQUIRED") router.push(loginPath(PATH));
      else setError(result.error.message);
    });
  }

  return (
    <div className="space-y-6">
      {addresses.length === 0 && editing !== "new" && <p>등록한 배송지가 없습니다.</p>}
      {addresses.length > 0 && (
        <ul className="divide-y divide-neutral-200 border-y border-neutral-200">
          {addresses.map((address) => (
            <li key={address.id} className="py-4">
              {editing === address.id ? (
                <AddressForm address={address} path={PATH} onSaved={saved} onCancel={() => setEditing(undefined)} />
              ) : (
                <>
                  <p className="font-medium break-words">
                    {address.recipient}
                    {address.isDefault && (
                      <span className="ml-2 rounded bg-green-700 px-2 py-0.5 text-xs text-white">기본 배송지</span>
                    )}
                  </p>
                  <p className="text-sm text-neutral-600">{formatPhone(address.phone)}</p>
                  <p className="mt-1 break-words">
                    ({address.zipcode}) {address.address} {address.addressDetail}
                  </p>
                  <p className="mt-2 flex gap-4 text-sm">
                    <button
                      type="button"
                      onClick={() => open(address.id)}
                      aria-label={`${address.recipient}님 배송지 수정`}
                      className="underline"
                    >
                      수정
                    </button>
                    <button
                      type="button"
                      onClick={() => remove(address)}
                      disabled={pending}
                      aria-label={`${address.recipient}님 배송지 삭제`}
                      className="underline disabled:opacity-60"
                    >
                      삭제
                    </button>
                  </p>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      <ErrorText>{error}</ErrorText>
      {editing === "new" ? (
        <section>
          <h2 className="mb-4 text-lg font-bold">새 배송지</h2>
          <AddressForm
            path={PATH}
            first={addresses.length === 0}
            onSaved={saved}
            onCancel={() => setEditing(undefined)}
          />
        </section>
      ) : addresses.length >= MAX_ADDRESSES ? (
        <p className="text-sm text-neutral-600">
          배송지는 {MAX_ADDRESSES}개까지 등록할 수 있습니다. 새로 등록하려면 기존 배송지를 삭제해 주세요.
        </p>
      ) : (
        <button
          type="button"
          onClick={() => open("new")}
          className="rounded-md bg-green-700 px-6 py-2 font-medium text-white hover:bg-green-800"
        >
          배송지 등록
        </button>
      )}
    </div>
  );
}
