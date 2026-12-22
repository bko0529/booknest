"use client";

import { type FormEvent, useState } from "react";
import { postJson } from "@/lib/post";
import { useReady } from "@/lib/use-ready";
import { type Person, validatePerson } from "@/lib/validate-person";
import { ErrorText, Field } from "./field";

type Props = {
  purpose: "FIND_EMAIL" | "RESET_PASSWORD" | "CHANGE_PHONE";
  description?: string;
  phoneLabel?: string;
  initialError?: string;
  // 인증한 뒤 할 일. 실패하면 보여줄 문구를 돌려준다.
  onVerified: (verificationToken: string) => Promise<string | undefined> | void;
};

// 이름, 생년월일, 전화번호로 본인인증을 하는 폼
export function IdentityForm({
  purpose,
  description = "가입할 때 입력한 정보로 본인인증을 해 주세요.",
  phoneLabel = "전화번호",
  initialError,
  onVerified,
}: Props) {
  const ready = useReady();
  const [values, setValues] = useState<Person>({ name: "", birthDate: "", phone: "" });
  const [errors, setErrors] = useState<Partial<Person>>({});
  const [formError, setFormError] = useState(initialError);
  const [pending, setPending] = useState(false);

  function change(name: keyof Person, value: string) {
    setValues((prev) => ({ ...prev, [name]: value }));
    setErrors((prev) => ({ ...prev, [name]: undefined }));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const invalid = validatePerson(values);
    setErrors(invalid);
    setFormError(undefined);
    if (Object.keys(invalid).length > 0) return;

    setPending(true);
    const result = await postJson<{ verificationToken: string }>("/api/identity-verifications", {
      purpose,
      ...values,
    });
    const error = result.ok ? await onVerified(result.data.verificationToken) : result.error.message;
    setPending(false);
    if (error) setFormError(error);
  }

  const field = (name: keyof Person) => ({ name, value: values[name], error: errors[name], onChange: change });

  return (
    // method="post"는 폼이 직접 보내지더라도 개인정보가 주소창에 남지 않게 한다.
    <form method="post" onSubmit={submit} noValidate className="space-y-4">
      <p className="text-neutral-600">{description}</p>
      <Field {...field("name")} label="이름" autoComplete="name" maxLength={50} />
      <Field {...field("birthDate")} label="생년월일" type="date" autoComplete="bday" />
      <Field {...field("phone")} label={phoneLabel} type="tel" autoComplete="tel" />
      <p className="text-sm text-neutral-600">테스트용 인증입니다. 실제로 본인을 확인하지 않습니다.</p>
      <ErrorText>{formError}</ErrorText>
      <button
        type="submit"
        disabled={!ready || pending}
        className="w-full rounded-md bg-green-700 px-4 py-3 font-medium text-white hover:bg-green-800 disabled:opacity-60"
      >
        {pending ? "확인하는 중..." : "본인인증"}
      </button>
    </form>
  );
}
