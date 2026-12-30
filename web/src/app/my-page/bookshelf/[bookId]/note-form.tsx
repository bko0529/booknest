"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";
import { ErrorText, Field, TextArea } from "@/components/field";
import type { ReadingNote } from "@/lib/api";
import { postJson, putJson } from "@/lib/post";
import { useReady } from "@/lib/use-ready";

const MAX_SENTENCE = 200;
const MAX_THOUGHT = 500;
const empty = { sentence: "", page: "", thought: "" };
type Values = typeof empty;
type Errors = Partial<Record<keyof Values | "form", string>>;

// 서버도 같은 규칙으로 다시 검사한다.
function validateNote({ sentence, page, thought }: Values): Errors {
  const errors: Errors = {};
  if (page && !/^[1-9]\d{0,4}$/.test(page)) errors.page = "쪽수를 1부터 99,999까지 숫자로 입력해 주세요.";
  else if (page && !sentence) errors.page = "쪽수는 문장과 함께 입력해 주세요.";
  if (!sentence && !thought) errors.form = "문장이나 감상을 입력해 주세요.";
  return errors;
}

type Props = { bookId: number; note?: ReadingNote; onClose?: () => void };

// note가 있으면 그 기록을 고치고, 없으면 새로 쓴다.
export function NoteForm({ bookId, note, onClose }: Props) {
  const router = useRouter();
  const ready = useReady();
  const [values, setValues] = useState<Values>(
    note ? { sentence: note.sentence ?? "", page: note.page?.toString() ?? "", thought: note.thought ?? "" } : empty,
  );
  const [errors, setErrors] = useState<Errors>({});
  const [pending, startTransition] = useTransition();
  const id = note ? `-${note.id}` : "";

  function change(changes: Partial<Values>) {
    setValues((before) => ({ ...before, ...changes }));
    setErrors({});
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = { sentence: values.sentence.trim(), page: values.page.trim(), thought: values.thought.trim() };
    const found = validateNote(trimmed);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    const body = {
      sentence: trimmed.sentence || null,
      page: trimmed.page ? Number(trimmed.page) : null,
      thought: trimmed.thought || null,
    };
    startTransition(async () => {
      const result = note
        ? await putJson(`/api/reading-notes/${note.id}`, body)
        : await postJson(`/api/bookshelf-items/${bookId}/notes`, body);
      if (!result.ok) return setErrors({ form: result.error.message });
      startTransition(() => {
        if (!note) setValues(empty);
        onClose?.();
        router.refresh();
      });
    });
  }

  return (
    <form method="post" onSubmit={submit} noValidate className="space-y-4">
      <TextArea
        name={`sentence${id}`}
        label="마음에 든 문장"
        value={values.sentence}
        hint={`${values.sentence.length} / ${MAX_SENTENCE}자. 100자까지는 문장 카드로 만들 수 있습니다.`}
        rows={3}
        maxLength={MAX_SENTENCE}
        onChange={(_name, sentence) => change({ sentence })}
      />
      <div className="w-40">
        <Field
          name={`page${id}`}
          label="쪽수 (선택)"
          value={values.page}
          error={errors.page}
          inputMode="numeric"
          autoComplete="off"
          maxLength={5}
          onChange={(_name, page) => change({ page })}
        />
      </div>
      <TextArea
        name={`thought${id}`}
        label="감상"
        value={values.thought}
        hint={`${values.thought.length} / ${MAX_THOUGHT}자`}
        rows={4}
        maxLength={MAX_THOUGHT}
        onChange={(_name, thought) => change({ thought })}
      />
      <ErrorText>{errors.form}</ErrorText>
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={!ready || pending}
          className="rounded-md bg-green-700 px-5 py-2 font-medium text-white hover:bg-green-800 disabled:opacity-60"
        >
          {pending ? "저장하는 중..." : note ? "고치기" : "기록하기"}
        </button>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            disabled={pending}
            className="rounded-md border border-neutral-400 px-5 py-2 font-medium hover:bg-neutral-100 disabled:opacity-60"
          >
            취소
          </button>
        )}
      </div>
    </form>
  );
}
