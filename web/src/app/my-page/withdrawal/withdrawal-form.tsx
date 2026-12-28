"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { ErrorText } from "@/components/field";
import { deleteJson } from "@/lib/post";
import { useReady } from "@/lib/use-ready";

export function WithdrawalForm() {
  const router = useRouter();
  const ready = useReady();
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!agreed) return setError("안내를 확인하고 체크해 주세요.");
    if (!confirm("정말 탈퇴할까요? 되돌릴 수 없습니다.")) return;
    setError(undefined);
    setPending(true);
    const result = await deleteJson("/api/users/me", {});
    if (result.ok) {
      // 숨은 화면에 남은 회원 정보까지 지우도록 페이지를 새로 연다.
      window.location.replace("/goodbye");
      return;
    }
    setPending(false);
    setError(result.error.message);
    // 그사이 주문이나 거래가 생겼으면 남은 일을 보여준다.
    router.refresh();
  }

  return (
    <form method="post" onSubmit={submit} noValidate>
      <label className="flex items-start gap-2">
        <input
          type="checkbox"
          checked={agreed}
          onChange={(event) => {
            setAgreed(event.target.checked);
            setError(undefined);
          }}
          className="mt-1 size-4 shrink-0 accent-green-700"
        />
        위 내용을 모두 확인했습니다.
      </label>
      <ErrorText>{error}</ErrorText>
      <button
        type="submit"
        disabled={!ready || pending}
        className="mt-4 w-full rounded-md bg-red-700 px-4 py-3 font-medium text-white hover:bg-red-800 disabled:opacity-60"
      >
        {pending ? "탈퇴하는 중..." : "탈퇴하기"}
      </button>
    </form>
  );
}
