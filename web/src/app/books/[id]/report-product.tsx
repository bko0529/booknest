"use client";

import Link from "next/link";
import { type FormEvent, use, useEffect, useRef, useState } from "react";
import { won } from "@/components/book-card";
import { ErrorText, Select, TextArea } from "@/components/field";
import type { MemberProduct } from "@/lib/api";
import { reportReasons } from "@/lib/labels";
import { loginPath } from "@/lib/login-path";
import { postJson } from "@/lib/post";
import { useDone } from "@/lib/use-done";

// 보고 있는 회원. 로그인하지 않았으면 null
export type Viewer = { id: number; isAdmin: boolean } | null;

type Props = { bookId: number; product: MemberProduct; viewer: Promise<Viewer> };

// 회원에게는 신고 버튼을, 관리자에게는 상품을 확인하고 숨기는 화면의 링크를 보여준다.
export function ReportProduct({ bookId, product, viewer }: Props) {
  const me = use(viewer);
  const [open, setOpen] = useState(false);
  const [done, setDone] = useDone();
  const name = `${product.sellerNickname}님의 중고 ${won(product.price)}`;
  const link = "text-neutral-600 underline";

  if (me?.isAdmin) {
    return (
      <Link href={`/admin/member-products/${product.id}`} aria-label={`${name} 확인하고 숨기기 (관리자)`} className="text-red-700 underline">
        관리자 확인
      </Link>
    );
  }
  if (!me) {
    return (
      <Link href={loginPath(`/books/${bookId}`)} aria-label={`로그인하고 ${name} 신고`} className={link}>
        신고
      </Link>
    );
  }
  if (me.id === product.sellerId) return null;
  return (
    <>
      <p role="status">{done}</p>
      {!done && (
        <button type="button" onClick={() => setOpen(true)} aria-label={`${name} 신고`} className={link}>
          신고
        </button>
      )}
      {open && (
        <ReportWindow
          productId={product.id}
          name={name}
          onClose={() => setOpen(false)}
          onDone={() => {
            setOpen(false);
            setDone("신고를 접수했습니다. 관리자가 확인합니다.");
          }}
        />
      )}
    </>
  );
}

type WindowProps = { productId: number; name: string; onClose: () => void; onDone: () => void };
type Errors = { reason?: string; detail?: string; form?: string };

function ReportWindow({ productId, name, onClose, onDone }: WindowProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState("");
  const [detail, setDetail] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const found: Errors = {
      reason: reason ? undefined : "신고 사유를 선택해 주세요.",
      detail: detail.trim() ? undefined : "상세 내용을 입력해 주세요.",
    };
    setErrors(found);
    if (found.reason || found.detail) return;
    setPending(true);
    const result = await postJson(`/api/products/${productId}/reports`, { reason, detail });
    setPending(false);
    if (result.ok) onDone();
    else setErrors({ form: result.error.message });
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="report-title"
      onCancel={(event) => {
        // Esc 키를 눌러도 취소로 처리한다.
        event.preventDefault();
        if (!pending) onClose();
      }}
      className="m-auto w-[min(26rem,calc(100%-2rem))] rounded-md p-6 text-base backdrop:bg-black/50"
    >
      <form method="post" onSubmit={submit} noValidate>
        <h2 id="report-title" className="text-lg font-bold">
          판매 글 신고
        </h2>
        <p className="mt-1 text-sm break-words text-neutral-600">{name}</p>
        <p className="mt-1 mb-5 text-sm break-keep text-neutral-600">누가 신고했는지 판매 회원에게 알리지 않습니다.</p>
        <div className="space-y-4">
          <Select
            name="reason"
            label="신고 사유"
            value={reason}
            error={errors.reason}
            options={Object.entries(reportReasons).map(([value, label]) => ({ value, label }))}
            onChange={(_name, value) => {
              setReason(value);
              setErrors((prev) => ({ ...prev, reason: undefined }));
            }}
          />
          <TextArea
            name="detail"
            label="상세 내용"
            value={detail}
            error={errors.detail}
            hint={`${detail.length} / 300자`}
            rows={4}
            maxLength={300}
            onChange={(_name, value) => {
              setDetail(value);
              setErrors((prev) => ({ ...prev, detail: undefined }));
            }}
          />
        </div>
        <ErrorText>{errors.form}</ErrorText>
        <div className="mt-5 flex gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={pending}
            className="flex-1 rounded-md border border-neutral-400 px-4 py-2 font-medium hover:bg-neutral-100 disabled:opacity-60"
          >
            취소
          </button>
          <button
            type="submit"
            disabled={pending}
            className="flex-1 rounded-md bg-green-700 px-4 py-2 font-medium text-white hover:bg-green-800 disabled:opacity-60"
          >
            {pending ? "신고하는 중..." : "신고하기"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
