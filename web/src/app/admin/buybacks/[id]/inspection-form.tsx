"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";
import { AiGrade } from "@/components/ai-photos";
import { ErrorText } from "@/components/field";
import { ImageInput } from "@/components/image-input";
import type { BuybackItem } from "@/lib/api";
import { gradeGuides, grades, judgedGrades } from "@/lib/labels";
import { postJson } from "@/lib/post";
import { useReady } from "@/lib/use-ready";

const button = "mt-4 rounded-md bg-green-700 px-4 py-2 font-medium text-white hover:bg-green-800 disabled:opacity-60";

function usePost(path: string) {
  const router = useRouter();
  const ready = useReady();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();
  const post = (body: object) => {
    setError(undefined);
    startTransition(async () => {
      const result = await postJson(path, body);
      if (!result.ok) setError(result.error.message);
      // 다른 관리자가 먼저 처리했어도 지금 상태를 다시 보여준다.
      router.refresh();
    });
  };
  return { post, error, setError, pending, disabled: !ready || pending };
}

export function StartInspection({ id }: { id: number }) {
  const { post, error, disabled } = usePost(`/api/admin/buyback-requests/${id}/start-inspection`);
  return (
    <div className="mt-4">
      <button type="button" onClick={() => post({})} disabled={disabled} className={button}>
        검수 시작
      </button>
      <p className="mt-2 text-sm text-neutral-600">책이 도착하면 눌러 주세요.</p>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

// 검수하는 책의 사진으로 AI에게 등급을 물어본다 (FR-MK-21). 사진은 저장하지 않는다.
function AiHelper({ item }: { item: BuybackItem }) {
  const [images, setImages] = useState<File[]>([]);
  const [error, setError] = useState<string>();
  return (
    <details className="mt-4">
      <summary className="cursor-pointer font-medium text-green-700">AI 등급 도우미</summary>
      <div className="mt-3 space-y-3">
        <ImageInput
          id={`ai-images-${item.id}`}
          label="책 사진 (저장하지 않습니다)"
          images={images}
          error={error}
          max={5}
          onChange={(next, message) => {
            setImages(next);
            setError(message);
          }}
        />
        <AiGrade images={images} />
      </div>
    </details>
  );
}

type Judged = NonNullable<BuybackItem["judgedGrade"]>;
const choices = Object.keys(judgedGrades) as Judged[];

export function InspectionForm({ id, items }: { id: number; items: BuybackItem[] }) {
  const { post, error, setError, pending, disabled } = usePost(`/api/admin/buyback-requests/${id}/inspection`);
  const [judged, setJudged] = useState<Record<number, Judged>>({});

  function submit(event: FormEvent) {
    event.preventDefault();
    if (items.some((item) => !judged[item.id])) return setError("모든 책의 등급을 골라 주세요.");
    if (!confirm("검수를 마칠까요? 마친 뒤에는 등급을 바꿀 수 없습니다.")) return;
    post({ items: items.map((item) => ({ id: item.id, grade: judged[item.id] })) });
  }

  return (
    <form onSubmit={submit} className="mt-10">
      <h2 className="mb-2 text-lg font-bold">등급 판정</h2>
      <ul className="mb-4 list-disc space-y-1 pl-5 text-sm break-keep text-neutral-600">
        {(Object.keys(grades) as (keyof typeof grades)[]).map((grade) => (
          <li key={grade}>
            {grades[grade]}: {gradeGuides[grade]}
          </li>
        ))}
        <li>신청 등급보다 낮거나 매입 불가인 책이 있으면 회원에게 확인을 받습니다.</li>
      </ul>
      <div className="space-y-4">
        {items.map((item, index) => (
          <fieldset key={item.id} disabled={pending} className="rounded-md border border-neutral-300 p-4 text-sm">
            <legend className="px-1 font-medium break-words">
              {index + 1}. {item.title}
            </legend>
            <p className="mb-2 text-neutral-600">신청 등급 {grades[item.requestedGrade]}</p>
            <div className="flex flex-wrap gap-x-6 gap-y-2">
              {choices.map((grade) => (
                <label key={grade} className="flex items-center gap-2">
                  <input
                    type="radio"
                    name={`item-${item.id}`}
                    checked={judged[item.id] === grade}
                    onChange={() => {
                      setError(undefined);
                      setJudged((current) => ({ ...current, [item.id]: grade }));
                    }}
                  />
                  {judgedGrades[grade]}
                </label>
              ))}
            </div>
            <AiHelper item={item} />
          </fieldset>
        ))}
      </div>
      <button type="submit" disabled={disabled} className={button}>
        {pending ? "저장하는 중..." : "검수 마치기"}
      </button>
      <ErrorText>{error}</ErrorText>
    </form>
  );
}
