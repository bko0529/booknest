"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";
import { ErrorText, TextArea } from "@/components/field";
import type { MemberProductDetail } from "@/lib/api";
import { postJson } from "@/lib/post";
import { useReady } from "@/lib/use-ready";

const button = "rounded-md px-4 py-2 font-medium disabled:opacity-60";
const outlined = `${button} border border-green-700 text-green-700 hover:bg-green-50`;

type Props = { id: number; status: MemberProductDetail["status"]; waiting: boolean };

// 판매 중이면 숨기거나 신고를 끝내고, 숨긴 상품이면 숨김을 해제한다.
export function ProductActions({ id, status, waiting }: Props) {
  const router = useRouter();
  const ready = useReady();
  const [pending, startTransition] = useTransition();
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string>();
  const [error, setError] = useState<string>();
  const disabled = !ready || pending;

  function send(action: "hide" | "unhide" | "dismiss-reports", question: string, body: object = {}) {
    if (!confirm(question)) return;
    setError(undefined);
    startTransition(async () => {
      const result = await postJson(`/api/admin/member-products/${id}/${action}`, body);
      if (result.ok) setReason("");
      else setError(result.error.message);
      // 상품이 먼저 팔렸거나 다른 관리자가 처리했어도 지금 상태를 다시 보여준다.
      router.refresh();
    });
  }

  function hide(event: FormEvent) {
    event.preventDefault();
    if (!reason.trim()) return setReasonError("숨김 사유를 입력해 주세요.");
    send("hide", "이 상품을 숨길까요? 판매 회원에게 숨김 사유를 알립니다.", { reason });
  }

  return (
    <section className="mt-8 border-t border-neutral-200 pt-6">
      <h2 className="mb-2 text-lg font-bold">처리</h2>
      {status === "ON_SALE" && (
        <form method="post" onSubmit={hide} noValidate>
          <TextArea
            name="reason"
            label="숨김 사유"
            value={reason}
            error={reasonError}
            hint={`${reason.length} / 200자 (판매 회원에게 보내므로 신고한 회원이 드러나지 않게 적어 주세요)`}
            rows={3}
            maxLength={200}
            onChange={(_name, value) => {
              setReason(value);
              setReasonError(undefined);
            }}
          />
          <button type="submit" disabled={disabled} className={`${button} mt-3 bg-red-700 text-white hover:bg-red-800`}>
            상품 숨기기
          </button>
        </form>
      )}
      {status === "HIDDEN" && (
        <>
          <p className="mb-4 text-sm break-keep text-neutral-600">
            숨김을 해제하면 다시 판매 중 상태가 되어 검색 결과와 도서 상세에 나옵니다.
          </p>
          <button
            type="button"
            onClick={() => send("unhide", "숨김을 해제하고 다시 판매하게 할까요?")}
            disabled={disabled}
            className={outlined}
          >
            숨김 해제
          </button>
        </>
      )}
      {(status === "HELD" || status === "SOLD") && (
        <p className="text-sm break-keep text-neutral-600">
          결제나 거래가 진행된 상품은 숨길 수 없습니다. 거래 중에 생긴 문제는 분쟁으로 처리합니다.
        </p>
      )}
      {status === "DELETED" && <p className="text-sm text-neutral-600">판매 회원이 삭제한 상품이라 처리할 것이 없습니다.</p>}
      {waiting && status !== "DELETED" && (
        <div className="mt-6">
          <p className="mb-3 text-sm break-keep text-neutral-600">
            확인한 결과 문제가 없으면 처리 대기 중인 신고를 모두 끝냅니다. 상품은 그대로 둡니다.
          </p>
          <button
            type="button"
            onClick={() => send("dismiss-reports", "처리 대기 중인 신고를 모두 문제 없음으로 처리할까요?")}
            disabled={disabled}
            className={outlined}
          >
            문제 없음
          </button>
        </div>
      )}
      <ErrorText>{error}</ErrorText>
    </section>
  );
}
