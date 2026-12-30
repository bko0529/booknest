"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { ErrorText, Field } from "@/components/field";
import type { ShelfItem } from "@/lib/api";
import { koreanToday } from "@/lib/format-date";
import { readingStatuses } from "@/lib/labels";
import { putJson } from "@/lib/post";
import { useDone } from "@/lib/use-done";
import { useReady } from "@/lib/use-ready";

type Status = keyof typeof readingStatuses;

export function ReadingForm({ item }: { item: ShelfItem }) {
  const router = useRouter();
  const ready = useReady();
  const [values, setValues] = useState({
    status: item.status,
    startedOn: item.startedOn ?? "",
    finishedOn: item.finishedOn ?? "",
  });
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  const [done, setDone] = useDone();

  function change(changes: Partial<typeof values>) {
    setValues((before) => ({ ...before, ...changes }));
    setError(undefined);
    setDone("");
  }

  // 다 읽음으로 바꾸면 다 읽은 날에 오늘을 넣어 둔다. 회원이 고칠 수 있다.
  const changeStatus = (status: Status) => change({ status, finishedOn: status === "DONE" ? values.finishedOn || koreanToday() : "" });

  async function submit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    const result = await putJson(`/api/bookshelf-items/${item.bookId}`, {
      status: values.status,
      startedOn: values.startedOn || null,
      finishedOn: values.finishedOn || null,
    });
    setPending(false);
    if (!result.ok) return setError(result.error.message);
    setDone("저장했습니다.");
    router.refresh();
  }

  return (
    <form method="post" onSubmit={submit} noValidate className="space-y-4">
      <fieldset className="flex gap-6">
        <legend className="sr-only">읽은 상태</legend>
        {(["READING", "DONE"] as const).map((status) => (
          <label key={status} className="flex items-center gap-2">
            <input
              type="radio"
              name="status"
              value={status}
              checked={values.status === status}
              onChange={() => changeStatus(status)}
              className="size-4 accent-green-700"
            />
            {readingStatuses[status]}
          </label>
        ))}
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          name="startedOn"
          type="date"
          label="읽기 시작한 날 (선택)"
          value={values.startedOn}
          onChange={(_name, startedOn) => change({ startedOn })}
        />
        {values.status === "DONE" && (
          <Field
            name="finishedOn"
            type="date"
            label="다 읽은 날 (선택)"
            value={values.finishedOn}
            onChange={(_name, finishedOn) => change({ finishedOn })}
          />
        )}
      </div>
      <ErrorText>{error}</ErrorText>
      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={!ready || pending}
          className="rounded-md bg-green-700 px-5 py-2 font-medium text-white hover:bg-green-800 disabled:opacity-60"
        >
          {pending ? "저장하는 중..." : "저장"}
        </button>
        <p role="status" className="text-sm text-green-700">
          {done}
        </p>
      </div>
    </form>
  );
}
