"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, use, useEffect, useRef, useState, useTransition } from "react";
import { won } from "@/components/book-card";
import { ErrorText, Field } from "@/components/field";
import type { MemberProduct, MyOffer } from "@/lib/api";
import { formatDateTime } from "@/lib/format-date";
import { loginPath } from "@/lib/login-path";
import { postJson } from "@/lib/post";
import type { Viewer } from "./report-product";

const MAX_OFFERS = 3;

type Props = { bookId: number; product: MemberProduct; viewer: Promise<Viewer>; offers: Promise<MyOffer[]> };

// 내가 보낸 제안의 상태를 보여주고, 제안할 수 있으면 제안 버튼을 보여준다.
export function OfferPrice({ bookId, product, viewer, offers }: Props) {
  const me = use(viewer);
  const offer = use(offers).find((found) => found.productId === product.id);
  const [open, setOpen] = useState(false);
  const name = `${product.sellerNickname}님의 중고 ${won(product.price)}`;
  // 판매가의 50% 이상, 판매가 미만에서 100원 단위로 고를 수 있는 가격
  const min = Math.ceil(product.price / 200) * 100;
  const max = product.price - 100;

  if (offer?.status === "WAITING") {
    return (
      <p className="mt-2 break-keep">
        {won(offer.price)}을 제안했습니다. {formatDateTime(offer.expiresAt)}까지 답을 기다립니다.
      </p>
    );
  }
  if (offer?.status === "ACCEPTED") {
    return (
      <div className="mt-2 rounded-md bg-green-50 p-3">
        <p className="font-medium break-keep">
          {won(offer.price)} 제안이 수락되었습니다. {formatDateTime(offer.expiresAt)}까지 이 가격에 살 수 있습니다.
        </p>
        <p className="mt-1 break-keep">상품을 맡아 두지 않으므로 다른 회원이 판매가로 먼저 살 수 있습니다.</p>
        <Link
          href={`/checkout?items=${product.id}:1`}
          aria-label={`${name} 제안한 가격으로 구매`}
          className="mt-2 inline-block rounded-md bg-green-700 px-3 py-1.5 font-medium text-white hover:bg-green-800"
        >
          제안한 가격으로 구매
        </Link>
      </div>
    );
  }
  if (!product.acceptsOffers || min > max || me?.isAdmin || me?.id === product.sellerId) return null;
  if (!me) {
    return (
      <Link href={loginPath(`/books/${bookId}`)} aria-label={`로그인하고 ${name}에 가격 제안`} className="mt-2 inline-block text-green-700 underline">
        가격 제안하기
      </Link>
    );
  }
  const left = MAX_OFFERS - (offer?.count ?? 0);
  return (
    <div className="mt-2 space-y-1">
      {(offer?.status === "REJECTED" || offer?.status === "EXPIRED") && (
        <p className="break-keep">
          {won(offer.price)} 제안이 {offer.status === "REJECTED" ? "거절" : "만료"}되었습니다.
        </p>
      )}
      {left > 0 ? (
        <button type="button" onClick={() => setOpen(true)} aria-label={`${name}에 가격 제안하기`} className="text-green-700 underline">
          가격 제안하기 ({left}번 남음)
        </button>
      ) : (
        <p className="break-keep text-neutral-600">이 상품에는 더 제안할 수 없습니다. 한 상품에 3번까지 제안할 수 있습니다.</p>
      )}
      {open && <OfferWindow productId={product.id} name={name} min={min} max={max} onClose={() => setOpen(false)} />}
    </div>
  );
}

type WindowProps = { productId: number; name: string; min: number; max: number; onClose: () => void };

function OfferWindow({ productId, name, min, max, onClose }: WindowProps) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [value, setValue] = useState("");
  const [error, setError] = useState<string>();
  const [formError, setFormError] = useState<string>();
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  // 서버도 같은 규칙으로 다시 검사한다.
  function submit(event: FormEvent) {
    event.preventDefault();
    const price = Number(value.trim());
    if (!/^\d+$/.test(value.trim()) || price % 100 !== 0) return setError("제안 가격을 100원 단위로 입력해 주세요.");
    if (price < min || price > max) return setError(`${won(min)}부터 ${won(max)}까지 제안할 수 있습니다.`);
    setFormError(undefined);
    startTransition(async () => {
      const result = await postJson(`/api/products/${productId}/offers`, { price });
      if (!result.ok) return setFormError(result.error.message);
      startTransition(() => {
        onClose();
        router.refresh();
      });
    });
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="offer-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!pending) onClose();
      }}
      className="m-auto w-[min(26rem,calc(100%-2rem))] rounded-md p-6 text-base backdrop:bg-black/50"
    >
      <form method="post" onSubmit={submit} noValidate>
        <h2 id="offer-title" className="text-lg font-bold">
          가격 제안
        </h2>
        <p className="mt-1 text-sm break-words text-neutral-600">{name}</p>
        <ul className="mt-3 mb-5 list-disc space-y-1 pl-5 text-sm break-keep">
          <li>판매 회원이 48시간 안에 답합니다. 답이 없거나 판매가가 바뀌면 만료됩니다.</li>
          <li>수락되면 24시간 동안 제안한 가격에 살 수 있습니다. 배송비는 따로 냅니다.</li>
          <li>
            <strong>상품을 맡아 두지 않습니다.</strong> 수락된 뒤에도 다른 회원이 판매가로 먼저 살 수 있습니다.
          </li>
        </ul>
        <Field
          name="offerPrice"
          label="제안 가격 (원)"
          value={value}
          error={error}
          hint={`${won(min)}부터 ${won(max)}까지, 100원 단위`}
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
            {pending ? "제안하는 중..." : "제안하기"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
