"use client";

import { useEffect, useRef, useState } from "react";
import { ErrorText } from "@/components/field";
import { useReady } from "@/lib/use-ready";
import { type BackgroundKey, backgrounds, CARD_SIZE, drawCard } from "./draw-card";

type Props = { sentence: string; title: string; author: string };

export function SentenceCard({ sentence, title, author }: Props) {
  const ready = useReady();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [background, setBackground] = useState<BackgroundKey>("paper");
  const [error, setError] = useState<string>();

  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (ctx) drawCard(ctx, background, { sentence, title, author });
  }, [background, sentence, title, author]);

  function save() {
    setError(undefined);
    canvas.current?.toBlob((blob) => {
      if (!blob) return setError("이미지를 만들지 못했습니다. 다시 시도해 주세요.");
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      // 파일 이름에 쓸 수 없는 글자는 뺀다.
      link.download = `문장카드_${title.replace(/[\\/:*?"<>|]/g, "").slice(0, 50)}.png`;
      link.click();
      // 저장을 시작한 뒤에 지운다.
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    }, "image/png");
  }

  return (
    <>
      <canvas
        ref={canvas}
        width={CARD_SIZE}
        height={CARD_SIZE}
        role="img"
        aria-label={`문장 카드: ${sentence} ${title}, ${author}`}
        className="aspect-square w-full rounded-md border border-neutral-200"
      />
      <fieldset className="mt-6">
        <legend className="mb-2 text-sm font-medium">배경</legend>
        <div className="flex flex-wrap gap-x-5 gap-y-3">
          {(Object.keys(backgrounds) as BackgroundKey[]).map((key) => (
            <label key={key} className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="background"
                value={key}
                checked={background === key}
                onChange={() => setBackground(key)}
                className="size-4 accent-green-700"
              />
              <span aria-hidden="true" className="size-5 rounded-sm border border-neutral-300" style={{ background: backgrounds[key].color }} />
              {backgrounds[key].name}
            </label>
          ))}
        </div>
      </fieldset>
      <button
        type="button"
        onClick={save}
        disabled={!ready}
        className="mt-6 w-full rounded-md bg-green-700 px-4 py-3 font-medium text-white hover:bg-green-800 disabled:opacity-60"
      >
        이미지 저장
      </button>
      <ErrorText>{error}</ErrorText>
    </>
  );
}
