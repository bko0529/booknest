"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";
import { ErrorText, TextArea } from "@/components/field";
import { postJson } from "@/lib/post";
import { useDone } from "@/lib/use-done";
import { useReady } from "@/lib/use-ready";

const MAX_LENGTH = 300;

// productId가 있으면 질문, questionId가 있으면 그 질문의 답변을 등록한다.
type Target = { productId: number } | { questionId: number };

export function QuestionForm({ target }: { target: Target }) {
  const router = useRouter();
  const ready = useReady();
  const [text, setText] = useState("");
  const [error, setError] = useState<string>();
  const [formError, setFormError] = useState<string>();
  const [done, setDone] = useDone();
  const [pending, startTransition] = useTransition();
  const isAnswer = "questionId" in target;
  const name = isAnswer ? "답변" : "질문";

  function submit(event: FormEvent) {
    event.preventDefault();
    setDone("");
    setFormError(undefined);
    if (!text.trim()) return setError(`${name}을 입력해 주세요.`);
    if (isAnswer && !confirm("답변은 한 번만 등록할 수 있고 고칠 수 없습니다. 등록할까요?")) return;
    startTransition(async () => {
      const result = isAnswer
        ? await postJson(`/api/product-questions/${target.questionId}/answer`, { answer: text })
        : await postJson(`/api/products/${target.productId}/questions`, { question: text });
      if (!result.ok) return setFormError(result.error.message);
      setText("");
      setDone(`${name}을 등록했습니다.`);
      router.refresh();
    });
  }

  return (
    <form method="post" onSubmit={submit} noValidate className="space-y-3">
      <TextArea
        name={isAnswer ? `answer-${target.questionId}` : "question"}
        label={isAnswer ? "답변하기" : "판매 회원에게 질문하기"}
        value={text}
        error={error}
        hint={`모든 사람에게 보입니다. 전화번호, 계좌번호, 웹 주소는 적을 수 없습니다. ${text.length} / ${MAX_LENGTH}자`}
        rows={3}
        maxLength={MAX_LENGTH}
        onChange={(_name, value) => {
          setText(value);
          setError(undefined);
        }}
      />
      <ErrorText>{formError}</ErrorText>
      <p role="status" className="text-sm text-green-700">
        {done}
      </p>
      <button
        type="submit"
        disabled={!ready || pending}
        className="rounded-md bg-green-700 px-4 py-2 font-medium text-white hover:bg-green-800 disabled:opacity-60"
      >
        {pending ? "등록하는 중..." : `${name} 등록`}
      </button>
    </form>
  );
}
