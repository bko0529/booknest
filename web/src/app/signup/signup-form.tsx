"use client";

import Link from "next/link";
import { type FormEvent, type HTMLInputTypeAttribute, useRef, useState, useSyncExternalStore } from "react";
import type { Term } from "@/lib/api";
import { postJson } from "@/lib/post";
import {
  type Errors,
  errorsFromServer,
  type FieldName,
  validateAccount,
  validatePerson,
  type Values,
} from "./validate";

const emptyValues: Values = { email: "", password: "", nickname: "", name: "", birthDate: "", phone: "" };
const personFields: FieldName[] = ["name", "birthDate", "phone"];

type FieldProps = {
  name: FieldName;
  label: string;
  value: string;
  error?: string;
  hint?: string;
  type?: HTMLInputTypeAttribute;
  autoComplete?: string;
  maxLength?: number;
  onChange: (name: FieldName, value: string) => void;
};

function Field({ name, label, error, hint, onChange, ...input }: FieldProps) {
  const messageId = `${name}-message`;
  return (
    <div>
      <label htmlFor={name} className="mb-1 block text-sm font-medium">
        {label}
      </label>
      <input
        id={name}
        name={name}
        {...input}
        onChange={(event) => onChange(name, event.target.value)}
        aria-invalid={Boolean(error)}
        aria-describedby={error || hint ? messageId : undefined}
        className="w-full rounded-md border border-neutral-300 px-3 py-2 aria-invalid:border-red-600"
      />
      {(error || hint) && (
        <p id={messageId} className={`mt-1 text-sm ${error ? "text-red-700" : "text-neutral-600"}`}>
          {error ?? hint}
        </p>
      )}
    </div>
  );
}

function ErrorText({ children }: { children?: string }) {
  return (
    <p role="alert" className="text-sm text-red-700">
      {children}
    </p>
  );
}

const noSubscribe = () => () => {};

export function SignupForm({ terms }: { terms: Term[] }) {
  // 자바스크립트가 준비되기 전에 제출하면 브라우저가 폼을 직접 보내므로, 그때까지 버튼을 막는다.
  const ready = useSyncExternalStore(noSubscribe, () => true, () => false);
  const formRef = useRef<HTMLFormElement>(null);
  const [values, setValues] = useState(emptyValues);
  const [agreed, setAgreed] = useState<Record<string, boolean>>({});
  const [verificationToken, setVerificationToken] = useState<string | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [pending, setPending] = useState<"verify" | "signup" | null>(null);
  const [joined, setJoined] = useState<{ nickname: string; pointBalance: number } | null>(null);

  function change(name: FieldName, value: string) {
    setValues((prev) => ({ ...prev, [name]: value }));
    setErrors((prev) => ({ ...prev, [name]: undefined }));
    // 인증한 뒤 이름, 생년월일, 전화번호를 바꾸면 다시 인증해야 한다.
    if (personFields.includes(name)) setVerificationToken(null);
  }

  function showErrors(next: Errors) {
    setErrors(next);
    const first = (Object.keys(emptyValues) as FieldName[]).find((name) => next[name]);
    if (first) formRef.current?.querySelector<HTMLInputElement>(`#${first}`)?.focus();
  }

  async function verify() {
    const invalid = validatePerson(values);
    if (Object.keys(invalid).length > 0) return showErrors(invalid);

    setErrors({});
    setPending("verify");
    const { name, birthDate, phone } = values;
    const result = await postJson<{ verificationToken: string }>("/api/identity-verifications", {
      purpose: "SIGNUP",
      name,
      birthDate,
      phone,
    });
    setPending(null);
    if (result.ok) setVerificationToken(result.data.verificationToken);
    else showErrors(errorsFromServer(result.error));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const missing = terms.find((term) => !agreed[term.type]);
    const invalid: Errors = { ...validateAccount(values), ...validatePerson(values) };
    if (missing) invalid.agreements = `${missing.title} 동의가 필요합니다.`;
    if (!verificationToken) invalid.identity = "본인인증을 완료해 주세요.";
    if (Object.keys(invalid).length > 0) return showErrors(invalid);

    setErrors({});
    setPending("signup");
    const result = await postJson<{ nickname: string; pointBalance: number }>("/api/users", {
      ...values,
      verificationToken,
      agreements: terms.map(({ type, version }) => ({ type, version })),
    });
    setPending(null);
    if (result.ok) return setJoined(result.data);
    if (result.error.code.startsWith("IDENTITY_")) setVerificationToken(null);
    showErrors(errorsFromServer(result.error));
  }

  if (joined) {
    return (
      <div role="status">
        <p className="text-lg font-medium">{joined.nickname}님, 가입을 축하합니다.</p>
        <p className="mt-2 text-neutral-600">
          가입 축하 적립금 {joined.pointBalance.toLocaleString("ko-KR")}원을 드렸습니다.
        </p>
        <Link href="/" className="mt-6 inline-block font-medium text-green-700 underline">
          첫 화면으로
        </Link>
      </div>
    );
  }

  const field = (name: FieldName) => ({ name, value: values[name], error: errors[name], onChange: change });

  return (
    // method="post"는 폼이 직접 보내지더라도 비밀번호가 주소창에 남지 않게 한다.
    <form ref={formRef} method="post" onSubmit={submit} noValidate className="space-y-10">
      <fieldset className="space-y-3">
        <legend className="mb-3 font-bold">약관 동의</legend>
        {terms.map((term) => (
          <div key={term.type} className="rounded-md border border-neutral-300 p-3">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={agreed[term.type] ?? false}
                onChange={(event) => {
                  const { checked } = event.target;
                  setAgreed((prev) => ({ ...prev, [term.type]: checked }));
                  setErrors((prev) => ({ ...prev, agreements: undefined }));
                }}
                className="size-4 accent-green-700"
              />
              {term.title} 동의 (필수)
            </label>
            <details className="mt-2 text-sm text-neutral-600">
              <summary className="cursor-pointer">전체 내용 보기</summary>
              <p className="mt-2 max-h-60 overflow-y-auto whitespace-pre-line">{term.content}</p>
            </details>
          </div>
        ))}
        <ErrorText>{errors.agreements}</ErrorText>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="mb-3 font-bold">계정 정보</legend>
        <Field {...field("email")} label="이메일 (아이디)" type="email" autoComplete="email" maxLength={100} />
        <Field
          {...field("password")}
          label="비밀번호"
          type="password"
          autoComplete="new-password"
          hint="영문, 숫자, 특수문자를 모두 포함해 8~16자"
        />
        <Field
          {...field("nickname")}
          label="닉네임"
          autoComplete="nickname"
          maxLength={30}
          hint="중고 책을 팔 때 판매자 이름으로 보입니다."
        />
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="mb-3 font-bold">본인인증</legend>
        <Field {...field("name")} label="이름" autoComplete="name" maxLength={50} />
        <Field {...field("birthDate")} label="생년월일" type="date" autoComplete="bday" />
        <Field {...field("phone")} label="전화번호" type="tel" autoComplete="tel" />
        <button
          type="button"
          onClick={verify}
          disabled={!ready || pending !== null || verificationToken !== null}
          className="w-full rounded-md border border-green-700 px-4 py-2 font-medium text-green-700 hover:bg-green-50 disabled:opacity-60"
        >
          {verificationToken ? "본인인증 완료" : pending === "verify" ? "인증하는 중..." : "본인인증"}
        </button>
        <p className="text-sm text-neutral-600">테스트용 인증입니다. 실제로 본인을 확인하지 않습니다.</p>
        <ErrorText>{errors.identity}</ErrorText>
      </fieldset>

      <div className="space-y-3">
        <ErrorText>{errors.form}</ErrorText>
        <button
          type="submit"
          disabled={!ready || pending !== null}
          className="w-full rounded-md bg-green-700 px-4 py-3 font-medium text-white hover:bg-green-800 disabled:opacity-60"
        >
          {pending === "signup" ? "가입하는 중..." : "가입하기"}
        </button>
      </div>
    </form>
  );
}
