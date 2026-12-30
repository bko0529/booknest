"use client";

import { useState } from "react";
import { judgedGrades } from "@/lib/labels";
import { postForm } from "@/lib/post";
import { ErrorText } from "./field";
import { useAi } from "./use-ai";

const button =
  "rounded-md border border-green-700 px-3 py-1.5 text-sm font-medium text-green-700 hover:bg-green-50 disabled:opacity-60";

function toForm(images: File[]): FormData {
  const form = new FormData();
  for (const image of images) form.append("images", image);
  return form;
}

type Suggestion = { grade: keyof typeof judgedGrades; reason: string } | null;

// 사진으로 등급을 제안받는다 (FR-MK-21). 등급은 자동으로 고르지 않는다.
export function AiGrade({ images, label = "AI에게 등급 물어보기" }: { images: File[]; label?: string }) {
  const { ask, pending, disabled, error, setError, consent } = useAi();
  const [answer, setAnswer] = useState<{ images: File[]; suggestion: Suggestion }>();

  function run() {
    if (images.length === 0) return setError("책 사진을 먼저 올려 주세요.");
    void ask(
      () => postForm<{ suggestion: Suggestion }>("/api/ai-grades", toForm(images)),
      ({ suggestion }) => setAnswer({ images, suggestion }),
    );
  }

  return (
    <div>
      <button type="button" onClick={run} disabled={disabled} className={button}>
        {pending ? "사진을 보는 중..." : label}
      </button>
      <ErrorText>{error}</ErrorText>
      <div role="status">
        {/* 사진을 바꾸면 예전 제안은 숨긴다. */}
        {!pending && !error && answer?.images === images && (
          <div className="mt-2 rounded-md bg-green-50 p-3 text-sm break-keep">
            {answer.suggestion ? (
              <>
                <p>
                  <strong>AI 제안: {judgedGrades[answer.suggestion.grade]}</strong>
                </p>
                <p className="mt-1">{answer.suggestion.reason}</p>
                <p className="mt-1 text-neutral-600">참고용입니다. 책을 보고 등급을 직접 골라 주세요.</p>
              </>
            ) : (
              <p>사진으로는 등급을 판단하기 어렵습니다. 등급을 직접 골라 주세요.</p>
            )}
          </div>
        )}
      </div>
      {consent}
    </div>
  );
}

type DraftProps = { images: File[]; written: boolean; onDraft: (description: string) => void };

// 사진으로 상태 설명의 초안을 받아 입력칸에 채운다 (FR-MK-20). 등록은 회원이 직접 한다.
export function AiDescription({ images, written, onDraft }: DraftProps) {
  const { ask, pending, disabled, error, setError, consent } = useAi();
  const [message, setMessage] = useState("");

  function run() {
    setMessage("");
    if (images.length === 0) return setError("책 사진을 먼저 올려 주세요.");
    if (written && !confirm("지금 쓴 상태 설명을 지우고 AI 초안으로 바꿀까요?")) return;
    void ask(
      () => postForm<{ description: string | null }>("/api/ai-descriptions", toForm(images)),
      ({ description }) => {
        if (description === null) return setMessage("사진으로는 책의 상태를 알기 어렵습니다. 상태 설명을 직접 입력해 주세요.");
        onDraft(description);
        setMessage("초안을 채웠습니다. 실제 책과 맞는지 확인하고 고쳐 주세요.");
      },
    );
  }

  return (
    <div>
      <button type="button" onClick={run} disabled={disabled} className={button}>
        {pending ? "사진을 보는 중..." : "AI로 상태 설명 초안 쓰기"}
      </button>
      <ErrorText>{error}</ErrorText>
      <p role="status" className="mt-1 text-sm break-keep text-green-700">
        {message}
      </p>
      {consent}
    </div>
  );
}
