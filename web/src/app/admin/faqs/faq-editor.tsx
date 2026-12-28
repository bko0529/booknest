"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";
import { ErrorText, Field, Select, TextArea } from "@/components/field";
import type { Faq } from "@/lib/api";
import { supportCategories } from "@/lib/labels";
import { deleteJson, postJson, putJson } from "@/lib/post";
import { useDone } from "@/lib/use-done";
import { useReady } from "@/lib/use-ready";

type Values = { category: string; question: string; answer: string };
type Errors = Partial<Record<keyof Values | "form", string>>;

const options = Object.entries(supportCategories).map(([value, label]) => ({ value, label }));

// faq가 있으면 수정, 없으면 등록
function FaqForm({ faq, onSaved, onClose }: { faq?: Faq; onSaved: () => void; onClose?: () => void }) {
  const router = useRouter();
  const ready = useReady();
  const [pending, startTransition] = useTransition();
  const [values, setValues] = useState<Values>({
    category: faq?.category ?? "",
    question: faq?.question ?? "",
    answer: faq?.answer ?? "",
  });
  const [errors, setErrors] = useState<Errors>({});
  // 한 화면에 폼이 여러 개 있으므로 입력칸 이름에 번호를 붙인다.
  const fieldName = (name: keyof Values) => `${name}-${faq?.id ?? "new"}`;
  const change = (name: keyof Values) => (_: string, value: string) => {
    setValues((prev) => ({ ...prev, [name]: value }));
    setErrors((prev) => ({ ...prev, [name]: undefined, form: undefined }));
  };

  function submit(event: FormEvent) {
    event.preventDefault();
    const found: Errors = {};
    if (!values.category) found.category = "유형을 선택해 주세요.";
    if (!values.question.trim()) found.question = "질문을 입력해 주세요.";
    if (!values.answer.trim()) found.answer = "답변을 입력해 주세요.";
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    startTransition(async () => {
      const result = faq ? await putJson(`/api/admin/faqs/${faq.id}`, values) : await postJson("/api/admin/faqs", values);
      if (!result.ok) return setErrors({ form: result.error.message });
      startTransition(() => {
        router.refresh();
        onSaved();
      });
    });
  }

  return (
    <form method="post" onSubmit={submit} noValidate className="space-y-4">
      <Select
        name={fieldName("category")}
        label="유형"
        value={values.category}
        error={errors.category}
        options={options}
        onChange={change("category")}
      />
      <Field
        name={fieldName("question")}
        label="질문"
        value={values.question}
        error={errors.question}
        autoComplete="off"
        maxLength={200}
        onChange={change("question")}
      />
      <TextArea
        name={fieldName("answer")}
        label="답변"
        value={values.answer}
        error={errors.answer}
        rows={5}
        maxLength={2000}
        onChange={change("answer")}
      />
      <ErrorText>{errors.form}</ErrorText>
      <div className="flex gap-2">
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            disabled={pending}
            className="rounded-md border border-neutral-400 px-4 py-2 font-medium hover:bg-neutral-100 disabled:opacity-60"
          >
            취소
          </button>
        )}
        <button
          type="submit"
          disabled={!ready || pending}
          className="rounded-md bg-green-700 px-4 py-2 font-medium text-white hover:bg-green-800 disabled:opacity-60"
        >
          {pending ? "저장하는 중..." : faq ? "수정하기" : "질문 등록"}
        </button>
      </div>
    </form>
  );
}

export function AddFaq() {
  const [saved, setSaved] = useState(0);
  const [done, setDone] = useDone();
  return (
    <section>
      <h2 className="mb-4 text-lg font-bold">질문 등록</h2>
      {/* 저장하면 key를 바꿔 빈 폼으로 다시 만든다. */}
      <FaqForm
        key={saved}
        onSaved={() => {
          setSaved((count) => count + 1);
          setDone("질문을 등록했습니다.");
        }}
      />
      <p role="status" className="mt-2 text-sm text-green-700">
        {done}
      </p>
    </section>
  );
}

export function FaqItem({ faq }: { faq: Faq }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();

  function remove() {
    if (!confirm(`「${faq.question}」 질문을 삭제할까요? 되돌릴 수 없습니다.`)) return;
    setError(undefined);
    startTransition(async () => {
      const result = await deleteJson(`/api/admin/faqs/${faq.id}`, {});
      if (!result.ok) setError(result.error.message);
      startTransition(() => router.refresh());
    });
  }

  return (
    <li className="rounded-md border border-neutral-300 p-5">
      {editing ? (
        <FaqForm faq={faq} onSaved={() => setEditing(false)} onClose={() => setEditing(false)} />
      ) : (
        <>
          <p className="text-sm text-neutral-600">{supportCategories[faq.category]}</p>
          <h3 className="font-bold break-words">{faq.question}</h3>
          <p className="mt-2 text-sm break-words whitespace-pre-line">{faq.answer}</p>
          <div className="mt-3 flex gap-4 text-sm">
            <button type="button" onClick={() => setEditing(true)} aria-label={`${faq.question} 수정`} className="text-green-700 underline">
              수정
            </button>
            <button
              type="button"
              onClick={remove}
              disabled={pending}
              aria-label={`${faq.question} 삭제`}
              className="text-red-700 underline disabled:opacity-60"
            >
              삭제
            </button>
          </div>
          <ErrorText>{error}</ErrorText>
        </>
      )}
    </li>
  );
}
