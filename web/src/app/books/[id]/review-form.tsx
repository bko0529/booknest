"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";
import { ErrorText, TextArea } from "@/components/field";
import { ImageInput } from "@/components/image-input";
import type { Review } from "@/lib/api";
import { postForm, putForm } from "@/lib/post";
import { useReady } from "@/lib/use-ready";

type Errors = { rating?: string; content?: string; images?: string; form?: string };
const ratings = [1, 2, 3, 4, 5];

// review가 있으면 수정, 없으면 등록
export function ReviewForm({ bookId, review, onClose }: { bookId: number; review?: Review; onClose?: () => void }) {
  const router = useRouter();
  const ready = useReady();
  const [pending, startTransition] = useTransition();
  const [rating, setRating] = useState(review?.rating ?? 0);
  const [content, setContent] = useState(review?.content ?? "");
  const [savedUrls, setSavedUrls] = useState(review?.imageUrls ?? []);
  const [images, setImages] = useState<File[]>([]);
  const [errors, setErrors] = useState<Errors>({});

  function submit(event: FormEvent) {
    event.preventDefault();
    const found: Errors = {
      rating: rating ? undefined : "평점을 선택해 주세요.",
      content: content.trim() ? undefined : "리뷰 내용을 입력해 주세요.",
    };
    setErrors(found);
    if (found.rating || found.content) return;
    const form = new FormData();
    form.append("rating", String(rating));
    form.append("content", content);
    for (const url of savedUrls) form.append("keepImageUrls", url);
    for (const image of images) form.append("images", image);
    startTransition(async () => {
      const result = review
        ? await putForm(`/api/reviews/${review.id}`, form)
        : await postForm(`/api/books/${bookId}/reviews`, form);
      if (!result.ok) return setErrors({ form: result.error.message });
      // 새 내용이 도착할 때 폼을 함께 닫아 예전 리뷰가 잠깐 보이지 않게 한다.
      startTransition(() => {
        router.refresh();
        onClose?.();
      });
    });
  }

  return (
    <form method="post" onSubmit={submit} noValidate className="space-y-5">
      <fieldset aria-describedby={errors.rating ? "rating-error" : undefined}>
        <legend className="mb-1 text-sm font-medium">평점</legend>
        <div className="flex items-center gap-1">
          {ratings.map((value) => (
            <label key={value} className="cursor-pointer rounded text-3xl leading-none text-green-700 has-focus-visible:outline-2">
              <input
                type="radio"
                name="rating"
                value={value}
                checked={rating === value}
                onChange={() => {
                  setRating(value);
                  setErrors((prev) => ({ ...prev, rating: undefined }));
                }}
                className="sr-only"
              />
              <span aria-hidden="true">{value <= rating ? "★" : "☆"}</span>
              <span className="sr-only">{value}점</span>
            </label>
          ))}
          <span aria-hidden="true" className="ml-2 text-sm text-neutral-600">
            {rating ? `${rating}점` : "별을 눌러 주세요."}
          </span>
        </div>
        {errors.rating && (
          <p id="rating-error" className="mt-1 text-sm text-red-700">
            {errors.rating}
          </p>
        )}
      </fieldset>
      <TextArea
        name="content"
        label="내용"
        value={content}
        error={errors.content}
        hint={`${content.length} / 500자`}
        rows={5}
        maxLength={500}
        onChange={(_name, value) => {
          setContent(value);
          setErrors((prev) => ({ ...prev, content: undefined }));
        }}
      />
      <ImageInput
        label="사진 (선택)"
        images={images}
        error={errors.images}
        savedUrls={savedUrls}
        onRemoveSaved={(url) => {
          setSavedUrls((prev) => prev.filter((other) => other !== url));
          setErrors((prev) => ({ ...prev, images: undefined }));
        }}
        onChange={(next, error) => {
          setImages(next);
          setErrors((prev) => ({ ...prev, images: error }));
        }}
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
          {pending ? "저장하는 중..." : review ? "수정하기" : "리뷰 등록"}
        </button>
      </div>
    </form>
  );
}
