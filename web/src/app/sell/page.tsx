import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { findChosen, getMe } from "@/lib/api";
import { chosenPath } from "@/lib/chosen-path";
import { loginPath } from "@/lib/login-path";
import { CompareForm } from "./compare-form";

export const metadata: Metadata = { title: "팔 때 가격 비교 | 북네스트" };

type Props = PageProps<"/sell">;

export default function SellPage({ searchParams }: Props) {
  return (
    <main className="mx-auto max-w-2xl px-6 py-12">
      <h1 className="mb-2 text-2xl font-bold">팔 때 가격 비교</h1>
      <p className="mb-8 break-keep text-neutral-600">
        북네스트에 팔 때와 다른 회원에게 직접 팔 때 받을 금액을 나란히 보여드립니다.
      </p>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <Compare searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Compare({ searchParams }: Pick<Props, "searchParams">) {
  const params = await searchParams;
  if (!(await getMe())) redirect(loginPath(chosenPath("/sell", params)));
  const chosen = await findChosen(params);
  return <CompareForm key={chosen && `${chosen.book.isbn}-${chosen.grade}`} initial={chosen} />;
}
