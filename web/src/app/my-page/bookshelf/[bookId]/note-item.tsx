"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ErrorText } from "@/components/field";
import type { ReadingNote } from "@/lib/api";
import { formatDate } from "@/lib/format-date";
import { deleteJson } from "@/lib/post";
import { canMakeCard } from "./card/can-make-card";
import { NoteForm } from "./note-form";

export function NoteItem({ bookId, note }: { bookId: number; note: ReadingNote }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const name = `${formatDate(note.createdAt)}에 쓴 기록`;

  function remove() {
    if (!confirm("이 기록을 삭제할까요?\n되돌릴 수 없습니다.")) return;
    setError(undefined);
    startTransition(async () => {
      const result = await deleteJson(`/api/reading-notes/${note.id}`, {});
      if (!result.ok) setError(result.error.message);
      startTransition(() => router.refresh());
    });
  }

  if (editing) {
    return (
      <li className="py-5">
        <NoteForm bookId={bookId} note={note} onClose={() => setEditing(false)} />
      </li>
    );
  }
  return (
    <li className="py-5 text-sm">
      {note.sentence && (
        <blockquote className="mb-2 border-l-2 border-green-700 pl-3 text-base break-words whitespace-pre-wrap">
          {note.sentence}
          {note.page !== null && <span className="ml-2 text-sm text-neutral-600">{note.page.toLocaleString("ko-KR")}쪽</span>}
        </blockquote>
      )}
      {note.thought && <p className="break-words whitespace-pre-wrap">{note.thought}</p>}
      <p className="mt-2 text-neutral-600">{formatDate(note.createdAt)}</p>
      <div className="mt-2 flex flex-wrap gap-4">
        {canMakeCard(note.sentence) && (
          <Link
            href={`/my-page/bookshelf/${bookId}/card/${note.id}`}
            aria-label={`${name}으로 문장 카드 만들기`}
            className="font-medium text-green-700 underline"
          >
            문장 카드 만들기
          </Link>
        )}
        <button type="button" onClick={() => setEditing(true)} disabled={pending} aria-label={`${name} 수정`} className="underline">
          수정
        </button>
        <button
          type="button"
          onClick={remove}
          disabled={pending}
          aria-label={`${name} 삭제`}
          className="text-red-700 underline disabled:opacity-60"
        >
          삭제
        </button>
      </div>
      <ErrorText>{error}</ErrorText>
    </li>
  );
}
