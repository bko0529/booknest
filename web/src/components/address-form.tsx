"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import type { Address } from "@/lib/api";
import { formatPhone } from "@/lib/format-phone";
import { loginPath } from "@/lib/login-path";
import { postJson, putJson } from "@/lib/post";
import { useReady } from "@/lib/use-ready";
import { AddressLookup } from "./address-lookup";
import { ErrorText, Field } from "./field";

const emptyValues = { recipient: "", phone: "", zipcode: "", address: "", addressDetail: "" };
type Values = typeof emptyValues;
type FieldName = keyof Values;
type Errors = Partial<Record<FieldName | "form", string>>;

function check(values: Values): Errors {
  const errors: Errors = {};
  if (!values.recipient.trim()) errors.recipient = "수령인 이름을 입력해 주세요.";
  if (!/^0\d{8,10}$/.test(values.phone.replace(/[\s-]/g, ""))) {
    errors.phone = "연락처를 확인해 주세요. 예: 010-1234-5678";
  }
  if (!values.zipcode) errors.zipcode = "주소 찾기에서 주소를 골라 주세요.";
  if (!values.addressDetail.trim()) errors.addressDetail = "상세 주소를 입력해 주세요.";
  return errors;
}

type Props = {
  // 있으면 수정하고, 없으면 새로 등록한다.
  address?: Address;
  // 저장한 뒤 돌아올 화면. 로그인이 풀렸을 때 쓴다.
  path: string;
  // 첫 배송지는 서버가 기본 배송지로 지정한다.
  first?: boolean;
  // 새로 등록했으면 그 배송지 번호를 넘긴다.
  onSaved: (newId?: number) => void;
  onCancel: () => void;
};

export function AddressForm({ address, path, first = false, onSaved, onCancel }: Props) {
  const ready = useReady();
  const router = useRouter();
  const [values, setValues] = useState<Values>(() =>
    address
      ? {
          recipient: address.recipient,
          phone: formatPhone(address.phone),
          zipcode: address.zipcode,
          address: address.address,
          addressDetail: address.addressDetail,
        }
      : emptyValues,
  );
  const [isDefault, setIsDefault] = useState(address?.isDefault ?? first);
  const [errors, setErrors] = useState<Errors>({});
  const [pending, setPending] = useState(false);

  function change(name: FieldName, value: string) {
    setValues((prev) => ({ ...prev, [name]: value }));
    setErrors((prev) => ({ ...prev, [name]: undefined }));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const invalid = check(values);
    setErrors(invalid);
    if (Object.keys(invalid).length > 0) return;

    setPending(true);
    const body = { ...values, isDefault };
    const result = address
      ? await putJson<null>(`/api/addresses/${address.id}`, body)
      : await postJson<{ id: number }>("/api/addresses", body);
    setPending(false);
    if (result.ok) onSaved(result.data?.id);
    else if (result.error.code === "LOGIN_REQUIRED") router.push(loginPath(path));
    else setErrors({ form: result.error.message });
  }

  const field = (name: FieldName) => ({ name, value: values[name], error: errors[name], onChange: change });

  return (
    // method="post"는 폼이 직접 보내지더라도 개인정보가 주소창에 남지 않게 한다.
    <form method="post" onSubmit={submit} noValidate className="space-y-4">
      <Field {...field("recipient")} label="수령인 이름" autoComplete="name" maxLength={50} />
      <Field {...field("phone")} label="연락처" type="tel" autoComplete="tel" maxLength={20} />
      <AddressLookup
        onSelect={(found) => {
          setValues((prev) => ({ ...prev, ...found }));
          setErrors((prev) => ({ ...prev, zipcode: undefined }));
        }}
      />
      <div>
        <p className="mb-1 text-sm font-medium">고른 주소</p>
        <p role="status" className="rounded-md bg-neutral-100 px-3 py-2">
          {values.zipcode ? `(${values.zipcode}) ${values.address}` : "아직 고르지 않았습니다."}
        </p>
        <ErrorText>{errors.zipcode}</ErrorText>
      </div>
      <Field {...field("addressDetail")} label="상세 주소" autoComplete="address-line2" maxLength={200} />
      {first ? (
        <p className="text-sm text-neutral-600">처음 등록하는 배송지는 기본 배송지가 됩니다.</p>
      ) : (
        <label className="flex w-fit items-center gap-2">
          <input
            type="checkbox"
            className="size-5 accent-green-700"
            checked={isDefault}
            onChange={(event) => setIsDefault(event.target.checked)}
          />
          기본 배송지로 지정
        </label>
      )}
      <ErrorText>{errors.form}</ErrorText>
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={!ready || pending}
          className="rounded-md bg-green-700 px-6 py-2 font-medium text-white hover:bg-green-800 disabled:opacity-60"
        >
          {pending ? "저장하는 중..." : address ? "수정" : "등록"}
        </button>
        <button type="button" onClick={onCancel} className="rounded-md border border-neutral-300 px-6 py-2">
          취소
        </button>
      </div>
    </form>
  );
}
