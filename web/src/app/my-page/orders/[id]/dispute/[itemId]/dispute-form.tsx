"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";
import { ErrorText, Select, TextArea } from "@/components/field";
import { ImageInput } from "@/components/image-input";
import type { DisputePreview } from "@/lib/api";
import { disputeReasons } from "@/lib/labels";
import { postForm } from "@/lib/post";
import { useReady } from "@/lib/use-ready";

type Errors = { reason?: string; detail?: string; images?: string; form?: string };

export function DisputeForm({ itemId, preview }: { itemId: string; preview: DisputePreview }) {
  const router = useRouter();
  const ready = useReady();
  const [pending, startTransition] = useTransition();
  const [reason, setReason] = useState("");
  const [detail, setDetail] = useState("");
  const [images, setImages] = useState<File[]>([]);
  const [errors, setErrors] = useState<Errors>({});
  const notReceived = reason === "NOT_RECEIVED";

  function submit(event: FormEvent) {
    event.preventDefault();
    const found: Errors = {
      reason: reason ? undefined : "분쟁 사유를 선택해 주세요.",
      detail: detail.trim() ? undefined : "상세 내용을 입력해 주세요.",
      images:
        reason && !notReceived && images.length === 0
          ? "받은 상품의 상태를 확인할 수 있는 사진을 올려 주세요."
          : undefined,
    };
    setErrors(found);
    if (found.reason || found.detail || found.images) return;
    const form = new FormData();
    form.append("reason", reason);
    form.append("detail", detail);
    for (const image of images) form.append("images", image);
    startTransition(async () => {
      const result = await postForm<{ id: number }>(`/api/order-items/${itemId}/disputes`, form);
      if (!result.ok) return setErrors({ form: result.error.message });
      router.replace(`/disputes/${result.data.id}`);
      router.refresh();
    });
  }

  return (
    <form method="post" onSubmit={submit} noValidate className="space-y-5">
      <Select
        name="reason"
        label="분쟁 사유"
        value={reason}
        error={errors.reason}
        options={preview.reasons.map((value) => ({ value, label: disputeReasons[value] }))}
        onChange={(_name, value) => {
          setReason(value);
          setErrors({});
        }}
      />
      <TextArea
        name="detail"
        label="상세 내용"
        value={detail}
        error={errors.detail}
        hint={`${detail.length} / 500자 (판매 회원에게도 보입니다)`}
        rows={5}
        maxLength={500}
        onChange={(_name, value) => {
          setDetail(value);
          setErrors((prev) => ({ ...prev, detail: undefined }));
        }}
      />
      <ImageInput
        label={notReceived ? "사진 (선택)" : "사진"}
        images={images}
        error={errors.images}
        max={5}
        onChange={(next, error) => {
          setImages(next);
          setErrors((prev) => ({ ...prev, images: error }));
        }}
      />
      <ErrorText>{errors.form}</ErrorText>
      <div className="flex gap-2">
        <Link
          href={`/my-page/orders/${preview.orderId}`}
          className="flex-1 rounded-md border border-neutral-400 px-4 py-2 text-center font-medium hover:bg-neutral-100"
        >
          돌아가기
        </Link>
        <button
          type="submit"
          disabled={!ready || pending}
          className="flex-1 rounded-md bg-green-700 px-4 py-2 font-medium text-white hover:bg-green-800 disabled:opacity-60"
        >
          {pending ? "신고하는 중..." : "분쟁 신고하기"}
        </button>
      </div>
    </form>
  );
}
