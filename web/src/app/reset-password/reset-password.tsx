"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { ErrorText, Field } from "@/components/field";
import { IdentityForm } from "@/components/identity-form";
import { postJson } from "@/lib/post";
import { useDone } from "@/lib/use-done";
import { PASSWORD_HINT, validatePassword } from "@/lib/validate-password";

export function ResetPassword() {
  const router = useRouter();
  const [verificationToken, setVerificationToken] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [passwordError, setPasswordError] = useState<string>();
  const [formError, setFormError] = useState<string>();
  const [pending, setPending] = useState(false);
  const [done, setDone] = useDone();

  async function submit(event: FormEvent) {
    event.preventDefault();
    const invalid = validatePassword(password);
    setPasswordError(invalid);
    setFormError(undefined);
    if (invalid) return;

    setPending(true);
    const result = await postJson("/api/auth/reset-password", { verificationToken, password });
    setPending(false);
    if (result.ok) {
      setPassword("");
      setVerificationToken(null);
      setDone("비밀번호를 바꿨습니다.");
      // 이 브라우저의 로그인도 해제됐으므로 상단 메뉴를 다시 그린다.
      router.refresh();
      return;
    }
    setFormError(result.error.message);
    // 인증이 만료됐거나 계정이 없으면 본인인증부터 다시 한다.
    if (["IDENTITY_NOT_VERIFIED", "ACCOUNT_NOT_FOUND"].includes(result.error.code)) setVerificationToken(null);
  }

  if (done) {
    return (
      <div role="status">
        <p className="text-lg font-medium">{done}</p>
        <p className="mt-2 text-neutral-600">모든 기기에서 로그아웃했습니다. 새 비밀번호로 로그인해 주세요.</p>
        <Link href="/login" className="mt-6 inline-block font-medium text-green-700 underline">
          로그인하기
        </Link>
      </div>
    );
  }

  if (!verificationToken) {
    return (
      <IdentityForm purpose="RESET_PASSWORD" initialError={formError} onVerified={(token) => setVerificationToken(token)} />
    );
  }

  return (
    <form method="post" onSubmit={submit} noValidate className="space-y-4">
      <Field
        name="password"
        label="새 비밀번호"
        type="password"
        autoComplete="new-password"
        value={password}
        error={passwordError}
        hint={PASSWORD_HINT}
        onChange={(_name, value) => {
          setPassword(value);
          setPasswordError(undefined);
        }}
      />
      <ErrorText>{formError}</ErrorText>
      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-md bg-green-700 px-4 py-3 font-medium text-white hover:bg-green-800 disabled:opacity-60"
      >
        {pending ? "바꾸는 중..." : "비밀번호 바꾸기"}
      </button>
    </form>
  );
}
