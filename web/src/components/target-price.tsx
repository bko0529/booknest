"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useRef, useState, useTransition } from "react";
import { putJson } from "@/lib/post";
import { won } from "./book-card";
import { ErrorText, Field } from "./field";

type Props = { bookId: number; title: string; listPrice: number; targetPrice: number | null };

// 관심 도서의 희망 가격을 보여주고, 누르면 정하는 창을 연다.
export function TargetPrice(props: Props) {
  const { title, targetPrice } = props;
  const [open, setOpen] = useState(false);
  return (
    <>
      {targetPrice !== null && <p>희망 가격 {won(targetPrice)}</p>}
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`${title} 희망 가격 ${targetPrice === null ? "정하기" : "바꾸기"}`}
        className="text-green-700 underline"
      >
        {targetPrice === null ? "희망 가격 정하기" : "희망 가격 바꾸기"}
      </button>
      {open && <TargetPriceWindow {...props} onClose={() => setOpen(false)} />}
    </>
  );
}

function TargetPriceWindow({ bookId, title, listPrice, targetPrice, onClose }: Props & { onClose: () => void }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [value, setValue] = useState(targetPrice === null ? "" : String(targetPrice));
  const [error, setError] = useState<string>();
  const [formError, setFormError] = useState<string>();
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  function save(price: number | null) {
    setFormError(undefined);
    startTransition(async () => {
      const result = await putJson(`/api/wishlists/${bookId}/target-price`, { targetPrice: price });
      if (!result.ok) return setFormError(result.error.message);
      onClose();
      router.refresh();
    });
  }

  // 서버도 같은 규칙으로 다시 검사한다.
  function submit(event: FormEvent) {
    event.preventDefault();
    const price = Number(value.trim());
    if (!/^\d+$/.test(value.trim()) || price === 0 || price % 100 !== 0) {
      return setError("희망 가격을 100원 단위로 입력해 주세요.");
    }
    if (price > listPrice) return setError(`희망 가격은 정가(${won(listPrice)})보다 높을 수 없습니다.`);
    save(price);
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="target-price-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!pending) onClose();
      }}
      className="m-auto w-[min(26rem,calc(100%-2rem))] rounded-md p-6 text-base backdrop:bg-black/50"
    >
      <form method="post" onSubmit={submit} noValidate>
        <h2 id="target-price-title" className="text-lg font-bold">
          희망 가격
        </h2>
        <p className="mt-1 text-sm break-words text-neutral-600">{title}</p>
        <p className="mt-3 mb-5 text-sm break-keep">
          이 가격 이하의 상품이 나오면 알려 드립니다. <strong>배송비를 뺀 판매가</strong>와 비교합니다. 희망 가격을 정하면 그보다 비싼 중고
          상품의 등록은 알리지 않습니다.
        </p>
        <Field
          name="targetPrice"
          label="희망 가격 (원)"
          value={value}
          error={error}
          hint={`정가 ${won(listPrice)} 이하, 100원 단위`}
          inputMode="numeric"
          autoComplete="off"
          maxLength={8}
          onChange={(_name, next) => {
            setValue(next);
            setError(undefined);
          }}
        />
        <ErrorText>{formError}</ErrorText>
        <div className="mt-5 flex gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={pending}
            className="flex-1 rounded-md border border-neutral-400 px-4 py-2 font-medium hover:bg-neutral-100 disabled:opacity-60"
          >
            닫기
          </button>
          <button
            type="submit"
            disabled={pending}
            className="flex-1 rounded-md bg-green-700 px-4 py-2 font-medium text-white hover:bg-green-800 disabled:opacity-60"
          >
            {pending ? "저장하는 중..." : "저장"}
          </button>
        </div>
        {targetPrice !== null && (
          <button type="button" onClick={() => save(null)} disabled={pending} className="mt-4 text-sm text-red-700 underline disabled:opacity-60">
            희망 가격 지우기
          </button>
        )}
      </form>
    </dialog>
  );
}
