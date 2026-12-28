import type { Metadata, Route } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getWithdrawalBlockers, requireMe, type WithdrawalBlocker } from "@/lib/api";
import { WithdrawalForm } from "./withdrawal-form";

export const metadata: Metadata = { title: "회원 탈퇴 | 북네스트" };

// 남은 일을 확인하거나 끝낼 수 있는 화면. 분쟁은 산 책과 판 책에 모두 있을 수 있어 연결하지 않는다.
const paths: Partial<Record<WithdrawalBlocker["code"], Route>> = {
  ORDER: "/my-page/orders",
  SALE: "/my-shop/orders",
  RETURN: "/my-page/orders",
  BUYBACK: "/my-page/buybacks",
  PRODUCT: "/my-shop",
  SETTLEMENT: "/my-shop/settlements",
};

export default function WithdrawalPage() {
  return (
    <main className="mx-auto max-w-lg px-6 py-12">
      <h1 className="mb-8 text-2xl font-bold">회원 탈퇴</h1>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <Withdrawal />
      </Suspense>
      <Link href="/my-page" className="mt-10 inline-block text-green-700 underline">
        마이페이지로
      </Link>
    </main>
  );
}

async function Withdrawal() {
  const me = await requireMe();
  if (me.role === "ADMIN") redirect("/my-page");
  const blockers = await getWithdrawalBlockers("/my-page/withdrawal");
  if (blockers.length > 0) {
    return (
      <>
        <p>아래 일이 끝난 뒤에 탈퇴할 수 있습니다.</p>
        <ul className="mt-4 divide-y divide-neutral-200 border-y border-neutral-200">
          {blockers.map(({ code, label, count }) => {
            const path = paths[code];
            return (
              <li key={code} className="flex justify-between gap-4 py-3">
                <span>
                  {label} <span className="font-medium">{count.toLocaleString("ko-KR")}건</span>
                </span>
                {path && (
                  <Link href={path} aria-label={`${label} 보기`} className="shrink-0 text-green-700 underline">
                    보기
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      </>
    );
  }
  return (
    <>
      <h2 className="mb-3 font-bold">탈퇴하기 전에 확인해 주세요</h2>
      <ul className="mb-8 list-disc space-y-2 pl-5">
        <li>남은 적립금 {me.pointBalance.toLocaleString("ko-KR")}원은 사라지고 되돌릴 수 없습니다.</li>
        <li>이름, 이메일, 닉네임, 전화번호, 생년월일, 정산 계좌, 배송지를 삭제합니다.</li>
        <li>알림, 장바구니, 관심 도서도 함께 삭제합니다.</li>
        <li>주문, 결제, 정산 기록과 리뷰는 남고, 이름 대신 ‘탈퇴한 회원’으로 보입니다.</li>
      </ul>
      <WithdrawalForm />
    </>
  );
}
