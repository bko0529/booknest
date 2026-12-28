"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";
import { ErrorText } from "@/components/field";
import { checkTracking, type Tracking, type TrackingErrors, TrackingFields } from "@/components/tracking-fields";
import { postJson } from "@/lib/post";
import { useReady } from "@/lib/use-ready";

// 입력하면 상태가 바뀌어 이 폼은 사라진다.
export function SendBackForm({ id, carriers }: { id: number; carriers: string[] }) {
  const router = useRouter();
  const ready = useReady();
  const [pending, startTransition] = useTransition();
  const [tracking, setTracking] = useState<Tracking>({ carrier: "", trackingNo: "" });
  const [errors, setErrors] = useState<TrackingErrors & { form?: string }>({});

  function submit(event: FormEvent) {
    event.preventDefault();
    const found = checkTracking(tracking);
    if (found) return setErrors(found);
    if (!confirm(`${tracking.carrier} ${tracking.trackingNo.trim()}\n이 송장번호가 맞나요? 입력한 뒤에는 고칠 수 없습니다.`)) return;
    setErrors({});
    startTransition(async () => {
      const result = await postJson(`/api/disputes/${id}/return-shipment`, tracking);
      if (!result.ok) setErrors({ form: result.error.message });
      else router.refresh();
    });
  }

  return (
    <form method="post" onSubmit={submit} noValidate className="mt-8 space-y-4 border-t border-neutral-200 pt-6">
      <h2 className="text-lg font-bold">돌려보낸 택배</h2>
      <TrackingFields
        id={id}
        carriers={carriers}
        value={tracking}
        errors={errors}
        onChange={(name, value) => {
          setTracking((prev) => ({ ...prev, [name]: value }));
          setErrors((prev) => ({ ...prev, [name]: undefined }));
        }}
      />
      <ErrorText>{errors.form}</ErrorText>
      <button
        type="submit"
        disabled={!ready || pending}
        className="rounded-md bg-green-700 px-4 py-2 font-medium text-white hover:bg-green-800 disabled:opacity-60"
      >
        {pending ? "저장하는 중..." : "송장번호 입력하기"}
      </button>
    </form>
  );
}
