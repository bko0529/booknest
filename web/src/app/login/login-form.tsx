"use client";

import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { ErrorText, Field } from "@/components/field";
import { type ApiError, postJson } from "@/lib/post";
import { useReady } from "@/lib/use-ready";
import { validatePerson } from "@/lib/validate-person";

const emptyValues = { email: "", password: "", name: "", birthDate: "", phone: "" };
type FieldName = keyof typeof emptyValues;
type Errors = Partial<Record<FieldName | "form", string>>;

// 이 오류를 받으면 본인인증을 해야 로그인할 수 있다.
const purposes: Record<string, string> = { LOGIN_LOCKED: "UNLOCK_LOGIN", ACCOUNT_DORMANT: "REACTIVATE" };

// next는 로그인한 뒤 돌아갈 주소이다.
export function LoginForm({ next }: { next: string }) {
  const ready = useReady();
  const router = useRouter();
  const [values, setValues] = useState(emptyValues);
  const [errors, setErrors] = useState<Errors>({});
  const [purpose, setPurpose] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  function change(name: FieldName, value: string) {
    setValues((prev) => ({ ...prev, [name]: value }));
    setErrors((prev) => ({ ...prev, [name]: undefined }));
    // 다른 아이디로 바꾸면 본인인증이 필요한지 다시 확인한다.
    if (name === "email") setPurpose(null);
  }

  async function requestLogin(): Promise<ApiError | null> {
    const { email, password, name, birthDate, phone } = values;
    let verificationToken: string | undefined;
    if (purpose) {
      const verified = await postJson<{ verificationToken: string }>("/api/identity-verifications", {
        purpose,
        name,
        birthDate,
        phone,
      });
      if (!verified.ok) return verified.error;
      verificationToken = verified.data.verificationToken;
    }
    const result = await postJson("/api/auth/login", { email, password, verificationToken });
    return result.ok ? null : result.error;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const invalid: Errors = purpose ? validatePerson(values) : {};
    if (!values.email.trim()) invalid.email = "이메일을 입력해 주세요.";
    if (!values.password) invalid.password = "비밀번호를 입력해 주세요.";
    setErrors(invalid);
    if (Object.keys(invalid).length > 0) return;

    setPending(true);
    const error = await requestLogin();
    setPending(false);
    if (!error) {
      router.replace(next as Route);
      router.refresh();
      return;
    }
    if (error.code in purposes) setPurpose(purposes[error.code]);
    // 본인인증으로 잠금이 풀렸지만 비밀번호가 틀린 경우이다. 다음에는 인증 없이 시도한다.
    if (error.code === "LOGIN_FAILED") setPurpose(null);
    setErrors({ form: error.message });
  }

  const field = (name: FieldName) => ({ name, value: values[name], error: errors[name], onChange: change });

  return (
    // method="post"는 폼이 직접 보내지더라도 비밀번호가 주소창에 남지 않게 한다.
    <form method="post" onSubmit={submit} noValidate className="space-y-4">
      <Field {...field("email")} label="이메일 (아이디)" type="email" autoComplete="username" maxLength={100} />
      <Field {...field("password")} label="비밀번호" type="password" autoComplete="current-password" />
      <ErrorText>{errors.form}</ErrorText>

      {purpose && (
        <fieldset className="space-y-4 pt-4">
          <legend className="font-bold">본인인증</legend>
          <Field {...field("name")} label="이름" autoComplete="name" maxLength={50} />
          <Field {...field("birthDate")} label="생년월일" type="date" autoComplete="bday" />
          <Field {...field("phone")} label="전화번호" type="tel" autoComplete="tel" />
          <p className="text-sm text-neutral-600">테스트용 인증입니다. 실제로 본인을 확인하지 않습니다.</p>
        </fieldset>
      )}

      <button
        type="submit"
        disabled={!ready || pending}
        className="w-full rounded-md bg-green-700 px-4 py-3 font-medium text-white hover:bg-green-800 disabled:opacity-60"
      >
        {pending ? "확인하는 중..." : purpose ? "본인인증하고 로그인" : "로그인"}
      </button>
      <p className="flex gap-4 text-sm">
        <Link href="/find-email" className="underline">
          아이디 찾기
        </Link>
        <Link href="/reset-password" className="underline">
          비밀번호 재설정
        </Link>
      </p>
      <p className="text-sm text-neutral-600">
        아직 회원이 아니신가요?{" "}
        <Link href="/signup" className="font-medium text-green-700 underline">
          회원가입
        </Link>
      </p>
    </form>
  );
}
