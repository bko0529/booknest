"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";
import { ErrorText, TextArea } from "@/components/field";
import { postJson } from "@/lib/post";
import { useReady } from "@/lib/use-ready";

export function AnswerForm({ id }: { id: number }) {
  const router = useRouter();
  const ready = useReady();
  const [pending, startTransition] = useTransition();
  const [answer, setAnswer] = useState("");
  const [errors, setErrors] = useState<{ answer?: string; form?: string }>({});

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!answer.trim()) return setErrors({ answer: "답변을 입력해 주세요." });
    if (!confirm("답변을 등록할까요? 등록한 뒤에는 바꿀 수 없습니다.")) return;
    setErrors({});
    startTransition(async () => {
      const result = await postJson(`/api/admin/inquiries/${id}/answer`, { answer });
      if (!result.ok) setErrors({ form: result.error.message });
      // 다른 관리자가 먼저 답변했어도 지금 상태를 다시 보여준다.
      router.refresh();
    });
  }

  return (
    <form method="post" onSubmit={submit} noValidate className="mt-10 space-y-4">
      <TextArea
        name="answer"
        label="답변"
        value={answer}
        error={errors.answer}
        hint={`${answer.length} / 1,000자`}
        rows={6}
        maxLength={1000}
        onChange={(_, value) => {
          setAnswer(value);
          setErrors({});
        }}
      />
      <ErrorText>{errors.form}</ErrorText>
      <button
        type="submit"
        disabled={!ready || pending}
        className="rounded-md bg-green-700 px-4 py-2 font-medium text-white hover:bg-green-800 disabled:opacity-60"
      >
        {pending ? "등록하는 중..." : "답변 등록"}
      </button>
    </form>
  );
}
