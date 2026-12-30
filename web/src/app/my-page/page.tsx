import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getSettlementAccount, requireMe } from "@/lib/api";
import { formatPhone } from "@/lib/format-phone";

export const metadata: Metadata = { title: "마이페이지 | 북네스트" };

export default function MyPage() {
  return (
    <main className="mx-auto max-w-lg px-6 py-12">
      <h1 className="mb-8 text-2xl font-bold">마이페이지</h1>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <AccountInfo />
        <SettlementAccountInfo />
      </Suspense>
      <section className="mt-10">
        <h2 className="mb-3 font-bold">내 활동</h2>
        <p className="flex flex-wrap gap-x-4 gap-y-2 font-medium text-green-700">
          <Link href="/my-page/orders" className="underline">
            주문 내역
          </Link>
          <Link href="/my-page/buybacks" className="underline">
            매입 신청 내역
          </Link>
          <Link href="/my-page/points" className="underline">
            적립금 내역
          </Link>
          <Link href="/my-page/bookshelf" className="underline">
            내 책장
          </Link>
          <Link href="/my-page/wishlist" className="underline">
            관심 도서
          </Link>
          <Link href="/my-page/addresses" className="underline">
            배송지 관리
          </Link>
        </p>
      </section>
    </main>
  );
}

async function SettlementAccountInfo() {
  const account = await getSettlementAccount("/my-page");
  return (
    <section className="mt-10">
      <h2 className="mb-3 font-bold">정산 계좌</h2>
      <p className="break-words">
        {account
          ? `${account.bankName} ${account.accountNumber} (예금주 ${account.accountHolder})`
          : "등록한 계좌가 없습니다. 책을 팔려면 대금을 받을 계좌를 등록해 주세요."}
      </p>
      <Link href="/my-page/settlement-account" className="mt-3 inline-block font-medium text-green-700 underline">
        {account ? "계좌 변경" : "계좌 등록"}
      </Link>
    </section>
  );
}

async function AccountInfo() {
  const me = await requireMe();
  const rows = [
    ["아이디", me.email],
    ["닉네임", me.nickname],
    ["이름", me.name],
    ["생년월일", me.birthDate],
    ["전화번호", formatPhone(me.phone)],
    ["적립금", `${me.pointBalance.toLocaleString("ko-KR")}원`],
  ];
  return (
    <section>
      <h2 className="mb-3 font-bold">계정 정보</h2>
      <dl className="divide-y divide-neutral-200 border-y border-neutral-200">
        {rows.map(([label, value]) => (
          <div key={label} className="flex gap-4 py-3">
            <dt className="w-24 shrink-0 text-neutral-600">{label}</dt>
            <dd className="min-w-0 break-words">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-6 flex flex-wrap gap-x-4 gap-y-2 font-medium text-green-700">
        <Link href="/my-page/password" className="underline">
          비밀번호 변경
        </Link>
        <Link href="/my-page/phone" className="underline">
          전화번호 변경
        </Link>
        {me.role === "USER" && (
          <Link href="/my-page/withdrawal" className="underline">
            회원 탈퇴
          </Link>
        )}
      </p>
    </section>
  );
}
