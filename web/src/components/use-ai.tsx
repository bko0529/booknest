"use client";

import { useEffect, useRef, useState } from "react";
import type { AiConsent } from "@/lib/api";
import { type ApiResult, getJson, putJson } from "@/lib/post";
import { useReady } from "@/lib/use-ready";
import { ErrorText } from "./field";

// AI 기능을 부르는 공통 틀 (FR-ES-09). 처음 쓰는 회원이면 전송 동의 창을 열고, 동의하면 하려던 일을 이어서 한다.
// 돌려준 consent를 화면에 함께 그려야 창이 보인다.
export function useAi() {
  const ready = useReady();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const [waiting, setWaiting] = useState<{ retry: () => void }>();

  async function ask<T>(send: () => Promise<ApiResult<T>>, onDone: (data: T) => void) {
    setError(undefined);
    setPending(true);
    const result = await send();
    setPending(false);
    if (result.ok) return onDone(result.data);
    if (result.error.code === "AI_CONSENT_REQUIRED") return setWaiting({ retry: () => void ask(send, onDone) });
    setError(result.error.message);
  }

  const consent = waiting && (
    <ConsentWindow
      onClose={() => setWaiting(undefined)}
      onAgreed={() => {
        setWaiting(undefined);
        waiting.retry();
      }}
    />
  );
  return { ask, pending, disabled: !ready || pending, error, setError, consent };
}

function ConsentWindow({ onClose, onAgreed }: { onClose: () => void; onAgreed: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [term, setTerm] = useState<AiConsent>();
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    let ignore = false;
    void getJson<AiConsent>("/api/users/me/ai-consent").then((result) => {
      if (ignore) return;
      if (result.ok) setTerm(result.data);
      else setError(result.error.message);
    });
    return () => {
      ignore = true;
      element?.close();
    };
  }, []);

  async function agree() {
    if (!term) return;
    setError(undefined);
    setPending(true);
    const result = await putJson("/api/users/me/ai-consent", { version: term.version });
    setPending(false);
    if (result.ok) onAgreed();
    else setError(result.error.message);
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="ai-consent-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!pending) onClose();
      }}
      className="m-auto w-[min(28rem,calc(100%-2rem))] rounded-md p-6 text-base backdrop:bg-black/50"
    >
      <h2 id="ai-consent-title" className="text-lg font-bold">
        {term?.title ?? "AI 기능 사용 동의"}
      </h2>
      <p className="mt-3 text-sm break-keep whitespace-pre-line">{term?.content ?? (error ? "" : "불러오는 중...")}</p>
      <ErrorText>{error}</ErrorText>
      <div className="mt-5 flex gap-2">
        <button
          type="button"
          onClick={onClose}
          disabled={pending}
          className="flex-1 rounded-md border border-neutral-400 px-4 py-2 font-medium hover:bg-neutral-100 disabled:opacity-60"
        >
          동의하지 않기
        </button>
        <button
          type="button"
          onClick={agree}
          disabled={!term || pending}
          className="flex-1 rounded-md bg-green-700 px-4 py-2 font-medium text-white hover:bg-green-800 disabled:opacity-60"
        >
          {pending ? "저장하는 중..." : "동의하고 쓰기"}
        </button>
      </div>
    </dialog>
  );
}
