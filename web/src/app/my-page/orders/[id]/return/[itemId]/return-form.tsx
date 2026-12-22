"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";
import { ErrorText, Select, TextArea } from "@/components/field";
import { ImageInput } from "@/components/image-input";
import { RefundSummary } from "@/components/refund-summary";
import type { ReturnPreview } from "@/lib/api";
import { returnReasons } from "@/lib/labels";
import { postForm } from "@/lib/post";
import { useReady } from "@/lib/use-ready";

type Errors = { reason?: string; detail?: string; images?: string; form?: string };

export function ReturnForm({ itemId, preview }: { itemId: string; preview: ReturnPreview }) {
  const orderPath = `/my-page/orders/${preview.orderId}` as const;
  const router = useRouter();
  const ready = useReady();
  const [pending, startTransition] = useTransition();
  const [reason, setReason] = useState("");
  const [detail, setDetail] = useState("");
  const [images, setImages] = useState<File[]>([]);
  const [errors, setErrors] = useState<Errors>({});
  const changeOfMind = reason === "CHANGE_OF_MIND";

  // 새 책에는 등급이 없다.
  const options = Object.entries(returnReasons)
    .filter(([value]) => value !== "GRADE_MISMATCH" || preview.type !== "NEW")
    .map(([value, label]) => ({ value, label }));

  function submit(event: FormEvent) {
    event.preventDefault();
    const found: Errors = {
      reason: reason ? undefined : "반품 사유를 선택해 주세요.",
      detail: detail.trim() ? undefined : "상세 사유를 입력해 주세요.",
      images: reason && !changeOfMind && images.length === 0 ? "상품의 상태를 확인할 수 있는 사진을 올려 주세요." : undefined,
    };
    setErrors(found);
    if (found.reason || found.detail || found.images) return;
    const form = new FormData();
    form.append("reason", reason);
    form.append("detail", detail);
    for (const image of images) form.append("images", image);
    startTransition(async () => {
      const result = await postForm(`/api/order-items/${itemId}/return-requests`, form);
      if (!result.ok) return setErrors({ form: result.error.message });
      router.replace(orderPath);
      router.refresh();
    });
  }

  return (
    <form method="post" onSubmit={submit} noValidate className="space-y-5">
      <Select
        name="reason"
        label="반품 사유"
        value={reason}
        error={errors.reason}
        options={options}
        onChange={(_name, value) => {
          setReason(value);
          setErrors({});
        }}
      />
      <TextArea
        name="detail"
        label="상세 사유"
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
      <ImageInput
        label={changeOfMind ? "사진 (선택)" : "사진"}
        images={images}
        error={errors.images}
        onChange={(next, error) => {
          setImages(next);
          setErrors((prev) => ({ ...prev, images: error }));
        }}
      />
      {reason && (
        <RefundSummary refund={changeOfMind ? preview.changeOfMind : preview.sellerFault}>
          {changeOfMind && "단순 변심이면 왕복 배송비 5,000원에서 이미 낸 배송비를 뺀 금액을 뺍니다. "}
          상품을 돌려받아 확인한 뒤 환불합니다.
        </RefundSummary>
      )}
      <ErrorText>{errors.form}</ErrorText>
      <div className="flex gap-2">
        <Link
          href={orderPath}
          className="flex-1 rounded-md border border-neutral-400 px-4 py-2 text-center font-medium hover:bg-neutral-100"
        >
          돌아가기
        </Link>
        <button
          type="submit"
          disabled={!ready || pending}
          className="flex-1 rounded-md bg-green-700 px-4 py-2 font-medium text-white hover:bg-green-800 disabled:opacity-60"
        >
          {pending ? "요청하는 중..." : "반품 요청하기"}
        </button>
      </div>
    </form>
  );
}
