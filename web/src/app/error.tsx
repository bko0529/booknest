"use client";

import { useTransition } from "react";

// 화면을 그리는 중에 오류가 나면 모든 화면에서 이 안내를 보여준다.
export default function ErrorPage({ retry }: { error: unknown; retry: () => void }) {
  const [pending, startTransition] = useTransition();
  return (
    <main role="alert" className="mx-auto max-w-lg px-6 py-12">
      <h1 className="text-2xl font-bold">화면을 불러오지 못했습니다</h1>
      <p className="mt-4 text-neutral-600">서버에 문제가 생겼습니다. 잠시 후 다시 시도해 주세요.</p>
      <button
        type="button"
        disabled={pending}
        onClick={() => startTransition(() => retry())}
        className="mt-6 rounded-md bg-green-700 px-4 py-2 font-medium text-white hover:bg-green-800 disabled:opacity-60"
      >
        다시 시도
      </button>
    </main>
  );
}
