"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";
import { ErrorText, TextArea } from "@/components/field";
import type { ReturnStatus } from "@/lib/api";
import { postJson } from "@/lib/post";
import { useReady } from "@/lib/use-ready";

const primary = "rounded-md bg-green-700 px-4 py-2 font-medium text-white hover:bg-green-800 disabled:opacity-60";
const secondary = "rounded-md border border-neutral-400 px-4 py-2 font-medium hover:bg-neutral-100 disabled:opacity-60";

// 요청 → 승인 또는 거절, 승인 → 검수. 끝난 요청에는 아무것도 보여주지 않는다.
export function ReturnActions({ id, status }: { id: number; status: ReturnStatus }) {
  const router = useRouter();
  const ready = useReady();
  const [pending, startTransition] = useTransition();
  const [rejectReason, setRejectReason] = useState("");
  const [resellable, setResellable] = useState<boolean>();
  const [errors, setErrors] = useState<{ field?: string; form?: string }>({});
  const disabled = !ready || pending;

  function send(action: "approve" | "reject" | "complete", body: object) {
    setErrors({});
    startTransition(async () => {
      const result = await postJson(`/api/admin/return-requests/${id}/${action}`, body);
      if (!result.ok) setErrors({ form: result.error.message });
      // 다른 관리자가 먼저 처리했어도 지금 상태를 다시 보여준다.
      router.refresh();
    });
  }

  function reject(event: FormEvent) {
    event.preventDefault();
    if (!rejectReason.trim()) return setErrors({ field: "거절 사유를 입력해 주세요." });
    send("reject", { rejectReason });
  }

  function complete(event: FormEvent) {
    event.preventDefault();
    if (resellable === undefined) return setErrors({ field: "검수 결과를 선택해 주세요." });
    send("complete", { resellable });
  }

  if (status === "REQUESTED") {
    return (
      <div className="mt-8 space-y-6 border-t border-neutral-200 pt-6">
        <ErrorText>{errors.form}</ErrorText>
        <div>
          <button type="button" onClick={() => send("approve", {})} disabled={disabled} className={primary}>
            반품 승인
          </button>
          <p className="mt-2 text-sm text-neutral-600">승인하면 배송사에 상품 회수를 접수합니다.</p>
        </div>
        <form method="post" onSubmit={reject} noValidate className="space-y-3">
          <TextArea
            name="rejectReason"
            label="거절 사유"
            value={rejectReason}
            error={errors.field}
            hint="회원의 주문 상세에 보입니다. 300자까지 입력할 수 있습니다."
            rows={3}
            maxLength={300}
            onChange={(_name, value) => {
              setRejectReason(value);
              setErrors({});
            }}
          />
          <button type="submit" disabled={disabled} className={secondary}>
            반품 거절
          </button>
        </form>
      </div>
    );
  }
  if (status === "APPROVED") {
    return (
      <form method="post" onSubmit={complete} noValidate className="mt-8 space-y-4 border-t border-neutral-200 pt-6">
        <fieldset aria-describedby="result-error" className="space-y-2">
          <legend className="mb-2 font-bold">돌아온 상품의 검수 결과</legend>
          {[
            { value: true, label: "정상품: 다시 판매합니다" },
            { value: false, label: "불량품: 다시 판매하지 않습니다" },
          ].map(({ value, label }) => (
            <label key={label} className="flex items-center gap-2">
              <input
                type="radio"
                name="resellable"
                checked={resellable === value}
                onChange={() => {
                  setResellable(value);
                  setErrors({});
                }}
              />
              {label}
            </label>
          ))}
        </fieldset>
        <div id="result-error">
          <ErrorText>{errors.field ?? errors.form}</ErrorText>
        </div>
        <button type="submit" disabled={disabled} className={primary}>
          {pending ? "환불하는 중..." : "검수 완료하고 환불"}
        </button>
      </form>
    );
  }
  return null;
}
