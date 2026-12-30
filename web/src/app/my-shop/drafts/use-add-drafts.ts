import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { postJson } from "@/lib/post";
import { useDone } from "@/lib/use-done";

// 고른 도서를 판매 준비 목록에 담고, 아래 목록을 새로 받는다.
export function useAddDrafts() {
  const router = useRouter();
  const [error, setError] = useState<string>();
  const [done, setDone] = useDone();
  const [pending, startTransition] = useTransition();

  function add(isbns: string[], onAdded?: () => void) {
    setError(undefined);
    setDone("");
    startTransition(async () => {
      const result = await postJson<{ added: number }>("/api/listing-drafts", { isbns });
      if (!result.ok) return setError(result.error.message);
      const { added } = result.data;
      setDone(added > 0 ? `${added}권을 판매 준비 목록에 담았습니다.` : "이미 판매 준비 목록에 있는 책입니다.");
      startTransition(() => {
        onAdded?.();
        router.refresh();
      });
    });
  }
  return { add, error, setError, done, setDone, pending };
}
