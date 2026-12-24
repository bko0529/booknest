"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ErrorText } from "@/components/field";
import type { MyReview as Mine } from "@/lib/api";
import { loginPath } from "@/lib/login-path";
import { deleteJson } from "@/lib/post";
import { ReviewForm } from "./review-form";

const box = "rounded-md border border-neutral-300 p-4";

// 리뷰를 쓰거나, 이미 쓴 내 리뷰를 고치고 지운다. mine이 null이면 로그인하지 않은 것이다.
export function MyReview({ bookId, mine }: { bookId: number; mine: Mine | null }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string>();

  if (mine?.status === "REMOVED") {
    return <p className="text-sm text-neutral-600">관리자가 리뷰를 삭제한 도서에는 다시 등록할 수 없습니다.</p>;
  }
  if (!mine || mine.status === "NOT_CONFIRMED") {
    return (
      <p className="text-sm text-neutral-600">
        이 도서를 구매확정한 회원만 리뷰를 쓸 수 있습니다.{" "}
        {!mine && (
          <Link href={loginPath(`/books/${bookId}`)} className="underline">
            로그인
          </Link>
        )}
      </p>
    );
  }
  if (!mine.review) {
    return (
      <div className={box}>
        <h3 className="mb-4 font-bold">리뷰 쓰기</h3>
        <ReviewForm bookId={bookId} />
      </div>
    );
  }

  const { review } = mine;
  function remove() {
    if (!confirm("내 리뷰를 삭제할까요?\n사진도 함께 지워지고 되돌릴 수 없습니다.")) return;
    setError(undefined);
    startTransition(async () => {
      const result = await deleteJson(`/api/reviews/${review.id}`, {});
      if (result.ok) router.refresh();
      else setError(result.error.message);
    });
  }

  if (editing) {
    return (
      <div className={box}>
        <h3 className="mb-4 font-bold">리뷰 수정</h3>
        <ReviewForm bookId={bookId} review={review} onClose={() => setEditing(false)} />
      </div>
    );
  }
  return (
    <div className={box}>
      <h3 className="font-bold">내 리뷰</h3>
      <p className="mt-1 text-sm">
        {review.rating}점을 주었습니다. 리뷰는 도서마다 한 번만 쓸 수 있고, 언제든 수정할 수 있습니다.
      </p>
      <div className="mt-3 flex gap-4 text-sm font-medium">
        <button type="button" onClick={() => setEditing(true)} disabled={pending} className="text-green-700 underline disabled:opacity-60">
          내 리뷰 수정
        </button>
        <button type="button" onClick={remove} disabled={pending} className="underline disabled:opacity-60">
          {pending ? "삭제하는 중..." : "내 리뷰 삭제"}
        </button>
      </div>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
