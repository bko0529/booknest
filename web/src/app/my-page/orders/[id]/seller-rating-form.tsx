"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";
import { ErrorText } from "@/components/field";
import { StarInput } from "@/components/star-input";
import { postJson } from "@/lib/post";
import { useReady } from "@/lib/use-ready";

type Props = { orderId: number; sellerId: number; nickname: string };

// 한 주문에서 판매자마다 한 번만 남길 수 있다.
export function SellerRatingForm({ orderId, sellerId, nickname }: Props) {
  const router = useRouter();
  const ready = useReady();
  const [pending, startTransition] = useTransition();
  const [rating, setRating] = useState(0);
  const [errors, setErrors] = useState<{ rating?: string; form?: string }>({});

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!rating) return setErrors({ rating: "평점을 선택해 주세요." });
    setErrors({});
    startTransition(async () => {
      const result = await postJson(`/api/orders/${orderId}/seller-ratings`, { sellerId, rating });
      if (result.ok) router.refresh();
      else setErrors({ form: result.error.message });
    });
  }

  return (
    <form method="post" onSubmit={submit} noValidate className="mt-3 space-y-2 rounded-md bg-neutral-100 p-4 text-sm">
      <StarInput
        name={`seller-rating-${sellerId}`}
        label={`${nickname}님과의 거래는 어땠나요?`}
        value={rating}
        error={errors.rating}
        onChange={(value) => {
          setRating(value);
          setErrors({});
        }}
      />
      <p className="text-neutral-600">평점은 한 번만 남길 수 있고, 남긴 뒤에는 바꿀 수 없습니다.</p>
      <ErrorText>{errors.form}</ErrorText>
      <button
        type="submit"
        disabled={!ready || pending}
        className="rounded-md bg-green-700 px-3 py-1.5 font-medium text-white hover:bg-green-800 disabled:opacity-60"
      >
        {pending ? "남기는 중..." : "판매자 평점 남기기"}
      </button>
    </form>
  );
}
