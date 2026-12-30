"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { AddressPicker } from "@/components/address-picker";
import { won } from "@/components/book-card";
import { ErrorText } from "@/components/field";
import type { Address, Chosen, FoundBook, SettlementAccount } from "@/lib/api";
import { grades } from "@/lib/labels";
import { loginPath } from "@/lib/login-path";
import { postJson } from "@/lib/post";
import { useReady } from "@/lib/use-ready";
import { fetchQuote, FindQuote, type Grade } from "./find-quote";

const MAX_BOOKS = 30;
const MIN_AMOUNT = 10_000;

// price가 null이면 담은 뒤에 매입하지 않게 된 책이다.
type Line = { key: number; book: FoundBook; grade: Grade; price: number | null };
type PayoutMethod = "CASH" | "POINT";
type Props = { addresses: Address[]; account: SettlementAccount | null; initial?: Chosen };

export function SellForm({ addresses, account, initial }: Props) {
  const router = useRouter();
  const ready = useReady();
  const [lines, setLines] = useState<Line[]>([]);
  const [addressId, setAddressId] = useState(addresses.find((address) => address.isDefault)?.id);
  const [method, setMethod] = useState<PayoutMethod>();
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const total = lines.reduce((sum, line) => sum + (line.price ?? 0), 0);

  function add(book: FoundBook, grade: Grade, price: number) {
    setError(undefined);
    setLines((prev) => [...prev, { key: (prev.at(-1)?.key ?? 0) + 1, book, grade, price }]);
  }

  // 담아 둔 사이에 바뀐 매입가를 다시 받아 온다.
  async function refreshPrices() {
    const isbns = [...new Set(lines.map((line) => line.book.isbn))];
    const quotes = new Map(await Promise.all(isbns.map(async (isbn) => [isbn, await fetchQuote(isbn)] as const)));
    setLines((prev) =>
      prev.map((line) => {
        const quote = quotes.get(line.book.isbn);
        if (!quote?.ok) return line;
        return { ...line, price: quote.data.unavailable ? null : quote.data.prices[line.grade] };
      }),
    );
  }

  function submit() {
    if (lines.some((line) => line.price === null)) return setError("매입 불가로 바뀐 책을 목록에서 빼 주세요.");
    if (total < MIN_AMOUNT) return setError("예상 매입가 합계가 10,000원 이상이어야 신청할 수 있습니다.");
    if (addressId === undefined) return setError("수거 주소를 선택해 주세요.");
    if (!method) return setError("정산 방법을 선택해 주세요.");
    if (method === "CASH" && !account) return setError("매입 대금을 받을 정산 계좌를 먼저 등록해 주세요.");
    setError(undefined);
    startTransition(async () => {
      const items = lines.map(({ book, grade, price }) => ({ isbn: book.isbn, grade, price }));
      const result = await postJson<{ id: number }>("/api/buyback-requests", { items, addressId, payoutMethod: method });
      if (result.ok) {
        // 다시 들어왔을 때 같은 책을 또 신청하지 않게 비운다.
        setLines([]);
        router.push(`/my-page/buybacks/${result.data.id}`);
        return;
      }
      const { code, message } = result.error;
      if (code === "LOGIN_REQUIRED") return router.push(loginPath("/buyback"));
      if (code === "NOT_BUYABLE" || code === "PRICE_CHANGED") await refreshPrices();
      setError(message);
    });
  }

  return (
    <div className="space-y-10">
      <div>
        <FindQuote key={initial && `${initial.book.isbn}-${initial.grade}`} initial={initial} full={lines.length >= MAX_BOOKS} onAdd={add} />
      </div>

      <section>
        <h2 className="mb-3 text-lg font-bold">
          신청 목록 ({lines.length}/{MAX_BOOKS}권)
        </h2>
        {lines.length === 0 ? (
          <p className="text-neutral-600">팔 책을 찾아서 담아 주세요.</p>
        ) : (
          <ul className="divide-y divide-neutral-200 border-y border-neutral-200 text-sm">
            {lines.map((line) => (
              <li key={line.key} className="flex items-start justify-between gap-4 py-3">
                <div className="min-w-0">
                  <p className="font-medium break-words">{line.book.title}</p>
                  <p className="text-neutral-600">등급 {grades[line.grade]}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className={`font-bold ${line.price === null ? "text-red-700" : ""}`}>
                    {line.price === null ? "매입 불가" : won(line.price)}
                  </p>
                  <button
                    type="button"
                    disabled={pending}
                    aria-label={`${line.book.title} 목록에서 빼기`}
                    onClick={() => {
                      setError(undefined);
                      setLines((prev) => prev.filter((other) => other.key !== line.key));
                    }}
                    className="underline"
                  >
                    빼기
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 flex justify-between gap-4 font-bold">
          <span>예상 매입가 합계</span>
          <span>{won(total)}</span>
        </p>
        <p className="mt-1 text-sm text-neutral-600">합계가 {won(MIN_AMOUNT)} 이상이면 신청할 수 있습니다.</p>
      </section>

      {/* 다른 화면에서 배송지를 바꾸고 돌아오면 목록을 새로 보여준다. */}
      <AddressPicker
        key={JSON.stringify(addresses)}
        title="수거 주소"
        path="/buyback"
        initialAddresses={addresses}
        selectedId={addressId}
        onSelect={(address) => setAddressId(address.id)}
      />

      <fieldset>
        <legend className="mb-3 text-lg font-bold">정산 방법</legend>
        <div className="space-y-3">
          <label className="flex items-start gap-3">
            <input
              type="radio"
              name="payoutMethod"
              checked={method === "CASH"}
              onChange={() => setMethod("CASH")}
              className="mt-1.5"
            />
            <span className="min-w-0">
              <span className="block font-medium">계좌 입금</span>
              <span className="block text-sm break-words text-neutral-600">
                {account
                  ? `${account.bankName} ${account.accountNumber}. 매입이 확정된 다음 날 입금합니다.`
                  : "정산 계좌를 먼저 등록해 주세요."}
              </span>
            </span>
          </label>
          {!account && (
            <Link href="/my-page/settlement-account" className="ml-7 inline-block text-sm font-medium text-green-700 underline">
              정산 계좌 등록하기
            </Link>
          )}
          <label className="flex items-start gap-3">
            <input
              type="radio"
              name="payoutMethod"
              checked={method === "POINT"}
              onChange={() => setMethod("POINT")}
              className="mt-1.5"
            />
            <span className="min-w-0">
              <span className="block font-medium">적립금</span>
              <span className="block text-sm break-keep text-neutral-600">
                매입 금액의 110%를 매입이 확정되면 바로 드립니다.
                {total > 0 && ` 지금 목록대로면 ${won(Math.floor((total * 11) / 10))}입니다.`}
              </span>
            </span>
          </label>
        </div>
      </fieldset>

      <div>
        <p className="mb-3 text-sm break-keep text-neutral-600">
          검수에서 매입 불가로 나온 책이나 회원님이 돌려받기로 한 책은 반송합니다. 반송 배송비 2,500원은 매입 금액에서 뺍니다.
        </p>
        <ErrorText>{error}</ErrorText>
        <button
          type="button"
          onClick={submit}
          disabled={!ready || pending || lines.length === 0}
          className="mt-2 w-full rounded-md bg-green-700 px-4 py-3 font-medium text-white hover:bg-green-800 disabled:opacity-60"
        >
          {pending ? "신청하는 중..." : "매입 신청하기"}
        </button>
      </div>
    </div>
  );
}
