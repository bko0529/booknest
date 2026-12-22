"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { loginPath } from "@/lib/login-path";
import { deleteJson, postJson } from "@/lib/post";
import { ErrorText } from "./field";

// wished가 null이면 로그인하지 않은 것이다.
export function WishButton({ bookId, title, wished }: { bookId: number; title: string; wished: boolean | null }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();
  const login = () => router.push(loginPath(`/books/${bookId}`));

  function toggle() {
    if (wished === null) return login();
    setError(undefined);
    startTransition(async () => {
      const result = wished
        ? await deleteJson(`/api/wishlists/${bookId}`, {})
        : await postJson("/api/wishlists", { bookId });
      if (!result.ok && result.error.code === "LOGIN_REQUIRED") return login();
      // 버튼 모양은 서버에서 다시 받은 값으로 바꾼다.
      if (result.ok) router.refresh();
      else setError(result.error.message);
    });
  }

  return (
    <div>
      <button
        type="button"
        onClick={toggle}
        disabled={pending}
        aria-label={`${title} 관심 도서 ${wished ? "해제" : "등록"}`}
        className={`rounded-md border border-green-700 px-4 py-2 text-sm font-medium disabled:opacity-60 ${
          wished ? "bg-green-700 text-white hover:bg-green-800" : "text-green-700 hover:bg-green-50"
        }`}
      >
        {wished ? "♥ 관심 도서 해제" : "♡ 관심 도서 등록"}
      </button>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
