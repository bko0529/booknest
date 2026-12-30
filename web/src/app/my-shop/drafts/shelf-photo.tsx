"use client";

import { useState } from "react";
import { BookCover } from "@/components/book-cover";
import { ErrorText } from "@/components/field";
import { ImageInput } from "@/components/image-input";
import { useAi } from "@/components/use-ai";
import type { FoundBook } from "@/lib/api";
import { postForm } from "@/lib/post";
import { useAddDrafts } from "./use-add-drafts";

type Found = { candidates: FoundBook[]; notFound: string[] };

export function ShelfPhoto() {
  const [images, setImages] = useState<File[]>([]);
  const [imageError, setImageError] = useState<string>();
  const [found, setFound] = useState<Found>();
  const [picked, setPicked] = useState<string[]>([]);
  const { ask, pending, disabled, error, consent } = useAi();
  const drafts = useAddDrafts();

  function reset() {
    setFound(undefined);
    setPicked([]);
    drafts.setError(undefined);
  }

  function read() {
    const image = images[0];
    if (!image) return setImageError("책장 사진을 먼저 올려 주세요.");
    reset();
    drafts.setDone("");
    const form = new FormData();
    form.append("images", image);
    void ask(() => postForm<Found>("/api/shelf-photos", form), setFound);
  }

  function toggle(isbn: string) {
    drafts.setError(undefined);
    setPicked((before) => (before.includes(isbn) ? before.filter((other) => other !== isbn) : [...before, isbn]));
  }

  function save() {
    if (picked.length === 0) return drafts.setError("담을 책을 골라 주세요.");
    drafts.add(picked, () => {
      reset();
      setImages([]);
    });
  }

  return (
    <div className="space-y-4">
      <ImageInput
        label="책등이 보이는 책장 사진"
        images={images}
        error={imageError}
        max={1}
        onChange={(next, message) => {
          setImages(next);
          setImageError(message);
        }}
      />
      <button
        type="button"
        onClick={read}
        disabled={disabled}
        className="rounded-md border border-green-700 px-4 py-2 font-medium text-green-700 hover:bg-green-50 disabled:opacity-60"
      >
        {pending ? "사진에서 책을 찾는 중..." : "AI로 책 찾기"}
      </button>
      <ErrorText>{error && `${error} 아래에서 책을 직접 찾을 수도 있습니다.`}</ErrorText>
      {consent}
      <div role="status" className="space-y-4">
        {drafts.done && <p className="text-sm text-green-700">{drafts.done}</p>}
        {found && found.candidates.length === 0 && (
          <p className="text-sm break-keep">사진에서 책을 찾지 못했습니다. 아래에서 책을 직접 찾아 담아 주세요.</p>
        )}
      </div>
      {found && found.candidates.length > 0 && (
        <fieldset disabled={drafts.pending}>
          <legend className="mb-2 text-sm break-keep">
            AI가 찾은 후보 {found.candidates.length}권입니다. 내 책이 맞는 것만 골라 주세요.
          </legend>
          <ul className="divide-y divide-neutral-200 border-y border-neutral-200 text-sm">
            {found.candidates.map((book) => (
              <li key={book.isbn}>
                <label className="flex items-start gap-3 py-3 hover:bg-green-50">
                  <input
                    type="checkbox"
                    checked={picked.includes(book.isbn)}
                    onChange={() => toggle(book.isbn)}
                    className="mt-1 size-4 shrink-0 accent-green-700"
                  />
                  <span className="w-12 shrink-0">
                    <BookCover url={book.coverUrl} />
                  </span>
                  <span className="min-w-0">
                    <span className="block font-medium break-words">{book.title}</span>
                    <span className="block break-words text-neutral-600">
                      {book.author} · {book.publisher}
                    </span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={save}
            className="mt-4 rounded-md bg-green-700 px-4 py-2 font-medium text-white hover:bg-green-800 disabled:opacity-60"
          >
            {drafts.pending ? "담는 중..." : `고른 책 ${picked.length}권 담기`}
          </button>
        </fieldset>
      )}
      <ErrorText>{drafts.error}</ErrorText>
      {found && found.notFound.length > 0 && (
        <div className="text-sm">
          <p className="break-keep">도서 정보를 찾지 못한 제목입니다. 아래에서 ISBN으로 찾아 담아 주세요.</p>
          <ul className="mt-1 list-disc pl-5 text-neutral-600">
            {found.notFound.map((title) => (
              <li key={title} className="break-words">
                {title}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
