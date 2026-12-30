"use client";

import type { ChangeEvent } from "react";

const MAX_BYTES = 4 * 1024 * 1024;
const TYPES = ["image/jpeg", "image/png", "image/webp"];

type Props = {
  id?: string; // 한 화면에 여러 개를 둘 때만 넘긴다.
  label: string;
  images: File[];
  error?: string;
  max?: number;
  onChange: (images: File[], error?: string) => void;
  // 이미 올린 사진. 수정할 때만 쓴다.
  savedUrls?: string[];
  onRemoveSaved?: (url: string) => void;
};

// 사진을 여러 번 나눠서 고를 수 있다. 서버도 개수, 용량, 형식을 다시 검사한다.
export function ImageInput({ id = "images", label, images, error, max = 3, onChange, savedUrls = [], onRemoveSaved }: Props) {
  function add(event: ChangeEvent<HTMLInputElement>) {
    const picked = [...(event.target.files ?? [])];
    // 같은 사진을 지웠다가 다시 고를 수 있게 비운다.
    event.target.value = "";
    if (picked.some((file) => !TYPES.includes(file.type))) {
      return onChange(images, "사진은 JPG, PNG, WebP 파일만 올릴 수 있습니다.");
    }
    if (picked.some((file) => file.size > MAX_BYTES)) return onChange(images, "사진은 한 장에 4MB까지 올릴 수 있습니다.");
    if (savedUrls.length + images.length + picked.length > max) {
      return onChange(images, `사진은 ${max}장까지 올릴 수 있습니다.`);
    }
    onChange([...images, ...picked]);
  }

  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium">
        {label}
      </label>
      <input
        id={id}
        type="file"
        // 고른 사진은 아래 목록에 보여주므로 브라우저의 "선택된 파일 없음" 글자는 숨긴다.
        accept={TYPES.join(",")}
        multiple
        aria-invalid={Boolean(error)}
        aria-describedby={`${id}-message`}
        onChange={add}
        className="w-full text-sm text-transparent file:text-neutral-900 file:rounded-md file:border file:border-solid file:border-neutral-400 file:bg-white file:px-3 file:py-2 file:font-medium"
      />
      <p id={`${id}-message`} className={`mt-1 text-sm ${error ? "text-red-700" : "text-neutral-600"}`}>
        {error ?? `JPG, PNG, WebP 파일을 ${max}장까지, 한 장에 4MB까지 올릴 수 있습니다.`}
      </p>
      {savedUrls.length > 0 && (
        <ul className="mt-2 grid grid-cols-3 gap-2 text-sm">
          {savedUrls.map((url, index) => (
            <li key={url}>
              {/* 지운 사진이 남지 않게 next/image로 저장하지 않고 그대로 보여준다. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={url} alt={`올린 사진 ${index + 1}`} className="aspect-square w-full rounded border border-neutral-200 object-cover" />
              <button
                type="button"
                aria-label={`올린 사진 ${index + 1} 빼기`}
                onClick={() => onRemoveSaved?.(url)}
                className="mt-1 underline"
              >
                빼기
              </button>
            </li>
          ))}
        </ul>
      )}
      {images.length > 0 && (
        <ul className="mt-2 space-y-1 text-sm">
          {images.map((image, index) => (
            <li key={`${index}-${image.name}`} className="flex justify-between gap-4">
              <span className="min-w-0 break-all">{image.name}</span>
              <button
                type="button"
                aria-label={`${image.name} 빼기`}
                onClick={() => onChange(images.filter((_, other) => other !== index))}
                className="shrink-0 underline"
              >
                빼기
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
