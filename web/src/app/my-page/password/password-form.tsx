"use client";

import Link from "next/link";
import { type FormEvent, useState } from "react";
import { ErrorText, Field } from "@/components/field";
import { patchJson } from "@/lib/post";
import { useDone } from "@/lib/use-done";
import { useReady } from "@/lib/use-ready";
import { PASSWORD_HINT, validatePassword } from "@/lib/validate-password";
import { Done } from "../done";

type FieldName = "currentPassword" | "newPassword";

export function PasswordForm() {
  const ready = useReady();
  const [values, setValues] = useState({ currentPassword: "", newPassword: "" });
  const [errors, setErrors] = useState<Partial<Record<FieldName | "form", string>>>({});
  const [locked, setLocked] = useState(false);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useDone();

  function change(name: FieldName, value: string) {
    setValues((prev) => ({ ...prev, [name]: value }));
    setErrors((prev) => ({ ...prev, [name]: undefined }));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const currentPassword = values.currentPassword ? undefined : "현재 비밀번호를 입력해 주세요.";
    const newPassword = validatePassword(values.newPassword);
    setErrors({ currentPassword, newPassword });
    if (currentPassword || newPassword) return;

    setPending(true);
    const result = await patchJson("/api/users/me/password", values);
    setPending(false);
    if (result.ok) {
      setValues({ currentPassword: "", newPassword: "" });
      return setDone("비밀번호를 바꿨습니다.");
    }
    const { code, message } = result.error;
    setLocked(code === "PASSWORD_LOCKED");
    setErrors(code === "PASSWORD_MISMATCH" ? { currentPassword: message } : { form: message });
  }

  if (done) return <Done>{done}</Done>;

  const field = (name: FieldName) => ({ name, value: values[name], error: errors[name], onChange: change });

  return (
    // method="post"는 폼이 직접 보내지더라도 비밀번호가 주소창에 남지 않게 한다.
    <form method="post" onSubmit={submit} noValidate className="space-y-4">
      <Field {...field("currentPassword")} label="현재 비밀번호" type="password" autoComplete="current-password" />
      <Field
        {...field("newPassword")}
        label="새 비밀번호"
        type="password"
        autoComplete="new-password"
        hint={PASSWORD_HINT}
      />
      <ErrorText>{errors.form}</ErrorText>
      {locked && (
        <Link href="/reset-password" className="inline-block text-sm font-medium text-green-700 underline">
          비밀번호 재설정
        </Link>
      )}
      <button
        type="submit"
        disabled={!ready || pending}
        className="w-full rounded-md bg-green-700 px-4 py-3 font-medium text-white hover:bg-green-800 disabled:opacity-60"
      >
        {pending ? "바꾸는 중..." : "비밀번호 바꾸기"}
      </button>
    </form>
  );
}
