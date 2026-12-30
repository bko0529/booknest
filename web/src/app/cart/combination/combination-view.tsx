"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useLayoutEffect, useState } from "react";
import { won } from "@/components/book-card";
import { ErrorText } from "@/components/field";
import type { OrderPreview } from "@/lib/api";
import { grades, productTypes } from "@/lib/labels";
import { loginPath } from "@/lib/login-path";
import { type ApiError, getJson, postJson } from "@/lib/post";
import { useReady } from "@/lib/use-ready";

type Combination = Omit<OrderPreview, "pointUsed" | "payAmount" | "pointBalance"> & { totalAmount: number };
type Book = { bookId: number; title: string };
type Found = { duplicated: Book[]; unmatched: Book[] } & (
  | { current: Combination; best: Combination; isBetter: boolean }
  | { current: null; best: null; isBetter: false }
);

export function CombinationView({ productIds, titles }: { productIds: number[]; titles: string[] }) {
  const router = useRouter();
  const ready = useReady();
  const [found, setFound] = useState<Found>();
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  // Next.js는 떠난 화면을 기억한다. 가격이 바뀔 수 있으므로 떠날 때 찾은 결과를 지운다.
  useLayoutEffect(
    () => () => {
      setFound(undefined);
      setError(undefined);
    },
    [],
  );

  function fail({ code, message }: ApiError) {
    if (code === "LOGIN_REQUIRED") router.push(loginPath(`/cart/combination?selected=${productIds.join(",")}`));
    else setError(message);
  }

  async function find(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const types = form.getAll("types");
    setFound(undefined);
    setError(undefined);
    if (types.length === 0) return setError("판매 유형을 하나 이상 골라 주세요.");
    const query = new URLSearchParams({
      selected: productIds.join(","),
      types: types.join(","),
      minGrade: String(form.get("minGrade")),
    });
    setPending(true);
    const result = await getJson<Found>(`/api/cart-combinations?${query}`);
    setPending(false);
    if (result.ok) setFound(result.data);
    else fail(result.error);
  }

  async function apply(best: Combination) {
    setError(undefined);
    setPending(true);
    const items = best.groups.flatMap((group) => group.items).map(({ productId, price }) => ({ productId, price }));
    const result = await postJson("/api/cart-combinations", { items, totalAmount: best.totalAmount });
    setPending(false);
    if (result.ok) return router.push("/cart");
    // 상태나 가격이 바뀌었으면 찾은 결과를 지워 다시 찾게 한다.
    if (result.error.code === "COMBINATION_CHANGED") setFound(undefined);
    fail(result.error);
  }

  return (
    <div className="space-y-8 text-sm">
      <section>
        <h2 className="mb-2 text-base font-bold">고른 도서 {titles.length}권</h2>
        <ul className="list-disc pl-5">
          {titles.map((title) => (
            <li key={title} className="break-words">
              {title}
            </li>
          ))}
        </ul>
      </section>
      <form method="post" onSubmit={find} className="space-y-4">
        <Options type="checkbox" name="types" legend="판매 유형" options={productTypes} checked={Object.keys(productTypes)} />
        <Options type="radio" name="minGrade" legend="가장 낮은 중고 등급" options={grades} checked={["FAIR"]} />
        <button
          type="submit"
          disabled={!ready || pending}
          className="rounded-md bg-green-700 px-4 py-2 text-base font-medium text-white hover:bg-green-800 disabled:opacity-60"
        >
          {pending ? "잠시만 기다려 주세요..." : "조합 찾기"}
        </button>
      </form>
      <ErrorText>{error}</ErrorText>
      <div role="status" className="space-y-6">
        {found && <Notes found={found} />}
        {found?.best && (
          <>
            <p className="text-base font-bold break-keep">{summary(found.current, found.best, found.isBetter)}</p>
            <div className="grid gap-6 md:grid-cols-2">
              <Compared title="지금 조합" combination={found.current} />
              <Compared title="찾은 조합" combination={found.best} before={found.current} />
            </div>
          </>
        )}
      </div>
      {found?.isBetter && (
        <div>
          <button
            type="button"
            onClick={() => void apply(found.best)}
            disabled={pending}
            className="w-full rounded-md bg-green-700 px-4 py-3 text-base font-medium text-white hover:bg-green-800 disabled:opacity-60"
          >
            찾은 조합으로 장바구니 바꾸기
          </button>
          <p className="mt-2 text-neutral-600">누르기 전에는 장바구니가 바뀌지 않습니다.</p>
        </div>
      )}
    </div>
  );
}

function summary(current: Combination, best: Combination, isBetter: boolean): string {
  if (!isBetter) return "지금 담은 조합이 이미 가장 쌉니다.";
  const saved = current.totalAmount - best.totalAmount;
  return saved > 0
    ? `${won(saved)}을 아낄 수 있습니다.`
    : `금액은 같지만 배송을 ${current.groups.length}번에서 ${best.groups.length}번으로 줄일 수 있습니다.`;
}

function Notes({ found: { duplicated, unmatched, best } }: { found: Found }) {
  const names = (books: Book[]) => books.map((book) => `「${book.title}」`).join(", ");
  return (
    <>
      {duplicated.length > 0 && (
        <p className="break-words">같은 도서를 2권 이상 담아 조합에서 뺐습니다: {names(duplicated)}</p>
      )}
      {unmatched.length > 0 && (
        <p className="break-words">
          조건에 맞는 상품이 없습니다: {names(unmatched)}
          {best ? ". 나머지 도서로 찾았습니다." : ". 조건을 바꿔 다시 찾아 주세요."}
        </p>
      )}
      {best && duplicated.length + unmatched.length > 0 && (
        <p className="break-keep text-neutral-600">뺀 도서와 함께 사면 배송비와 묶음 할인이 아래 금액과 달라질 수 있습니다.</p>
      )}
    </>
  );
}

// before가 있으면 그 조합에 없던 상품에 "바뀜"을 붙인다.
function Compared({ title, combination, before }: { title: string; combination: Combination; before?: Combination }) {
  const old = before?.groups.flatMap((group) => group.items).map((item) => item.productId);
  return (
    <section className="min-w-0 rounded-md border border-neutral-300 p-4">
      <h2 className="mb-3 text-base font-bold">{title}</h2>
      <div className="space-y-4">
        {combination.groups.map((group) => (
          <div key={group.sellerId ?? "booknest"}>
            <h3 className="font-medium break-words">
              {group.sellerId === null ? "북네스트 배송" : `${group.sellerNickname}님 배송`}
            </h3>
            <ul className="my-2 divide-y divide-neutral-200 border-y border-neutral-200">
              {group.items.map((item) => (
                <li key={item.productId} className="flex gap-3 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="break-words">
                      {item.title}
                      {old && !old.includes(item.productId) && <strong className="ml-2 text-green-700">바뀜</strong>}
                    </p>
                    <p className="text-neutral-600">
                      {productTypes[item.type]}
                      {item.grade && ` · 등급 ${grades[item.grade]}`}
                      {item.offered && " · 제안 가격"}
                    </p>
                  </div>
                  <p className="shrink-0">{won(item.price)}</p>
                </li>
              ))}
            </ul>
            <p className="text-right">
              {group.discountAmount > 0 && `묶음 할인 -${won(group.discountAmount)}, `}배송비 {won(group.shippingFee)}
            </p>
          </div>
        ))}
      </div>
      <p className="mt-4 flex justify-between border-t border-neutral-300 pt-3 text-base font-bold">
        <span>총 금액</span>
        <span>{won(combination.totalAmount)}</span>
      </p>
    </section>
  );
}

type OptionsProps = {
  type: "checkbox" | "radio";
  name: string;
  legend: string;
  options: Record<string, string>;
  checked: string[];
};

const Options = ({ type, name, legend, options, checked }: OptionsProps) => (
  <fieldset>
    <legend className="mb-2 font-medium">{legend}</legend>
    <div className="flex flex-wrap gap-x-5 gap-y-2">
      {Object.entries(options).map(([value, label]) => (
        <label key={value} className="flex items-center gap-2">
          <input
            type={type}
            name={name}
            value={value}
            defaultChecked={checked.includes(value)}
            className="size-4 accent-green-700"
          />
          {label}
        </label>
      ))}
    </div>
  </fieldset>
);
