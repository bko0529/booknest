"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { ErrorText, Field, Select } from "@/components/field";
import type { SettlementAccount } from "@/lib/api";
import { putJson } from "@/lib/post";
import { useDone } from "@/lib/use-done";
import { useReady } from "@/lib/use-ready";
import { Done } from "../done";

type FieldName = keyof SettlementAccount;

// 서버도 같은 규칙으로 다시 검사한다.
function validateAccount(values: SettlementAccount) {
  const errors: Partial<Record<FieldName, string>> = {};
  if (!values.bankName) errors.bankName = "은행을 선택해 주세요.";
  if (!/^\d{10,16}$/.test(values.accountNumber.replace(/[\s-]/g, ""))) {
    errors.accountNumber = "계좌번호는 숫자 10~16자리로 입력해 주세요.";
  }
  if (!values.accountHolder.trim()) errors.accountHolder = "예금주를 입력해 주세요.";
  return errors;
}

export function SettlementAccountForm({ account, banks }: { account: SettlementAccount | null; banks: string[] }) {
  const router = useRouter();
  const ready = useReady();
  const [values, setValues] = useState(account ?? { bankName: "", accountNumber: "", accountHolder: "" });
  const [errors, setErrors] = useState<Partial<Record<FieldName | "form", string>>>({});
  const [pending, setPending] = useState(false);
  const [done, setDone] = useDone();

  function change(name: FieldName, value: string) {
    setValues((prev) => ({ ...prev, [name]: value }));
    setErrors((prev) => ({ ...prev, [name]: undefined }));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const found = validateAccount(values);
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setPending(true);
    const result = await putJson<{ account: SettlementAccount }>("/api/users/me/settlement-account", values);
    setPending(false);
    if (!result.ok) {
      const { code, message } = result.error;
      return setErrors(code === "ACCOUNT_HOLDER_MISMATCH" ? { accountHolder: message } : { form: message });
    }
    setValues(result.data.account);
    setDone(account ? "정산 계좌를 바꿨습니다." : "정산 계좌를 등록했습니다.");
    // 마이페이지로 돌아갔을 때 새 계좌가 보이게 한다.
    router.refresh();
  }

  if (done) return <Done>{done}</Done>;

  const field = (name: FieldName) => ({ name, value: values[name], error: errors[name], onChange: change });

  return (
    // method="post"는 폼이 직접 보내지더라도 계좌번호가 주소창에 남지 않게 한다.
    <form method="post" onSubmit={submit} noValidate className="space-y-4">
      <Select {...field("bankName")} label="은행" options={banks.map((bank) => ({ value: bank, label: bank }))} />
      <Field
        {...field("accountNumber")}
        label="계좌번호"
        inputMode="numeric"
        autoComplete="off"
        maxLength={30}
        hint="-는 넣어도 되고 빼도 됩니다."
      />
      <Field
        {...field("accountHolder")}
        label="예금주"
        autoComplete="name"
        maxLength={50}
        hint="회원 이름과 같아야 합니다."
      />
      <ErrorText>{errors.form}</ErrorText>
      <button
        type="submit"
        disabled={!ready || pending}
        className="w-full rounded-md bg-green-700 px-4 py-3 font-medium text-white hover:bg-green-800 disabled:opacity-60"
      >
        {pending ? "저장하는 중..." : account ? "계좌 바꾸기" : "계좌 등록"}
      </button>
    </form>
  );
}
