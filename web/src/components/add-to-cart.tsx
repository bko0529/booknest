"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { loginPath } from "@/lib/login-path";
import { postJson } from "@/lib/post";
import { ErrorText } from "./field";
import { QuantityForm } from "./quantity-form";

type Props = { bookId: number; productId: number; title: string; withQuantity?: boolean };

// 새 책은 수량을 입력해서 담고, 중고 상품은 1개씩 담는다.
export function AddToCart({ bookId, productId, title, withQuantity = false }: Props) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [added, setAdded] = useState(false);
  const [error, setError] = useState<string>();

  async function add(quantity: number) {
    setError(undefined);
    setAdded(false);
    setPending(true);
    const result = await postJson("/api/cart-items", { productId, quantity });
    setPending(false);
    if (result.ok) setAdded(true);
    else if (result.error.code === "LOGIN_REQUIRED") router.push(loginPath(`/books/${bookId}`));
    else setError(result.error.message);
  }

  return (
    <div className="mt-3">
      {withQuantity ? (
        <QuantityForm title={title} initial={1} buttonText="장바구니 담기" pending={pending} onSubmit={add} />
      ) : (
        <button
          type="button"
          onClick={() => add(1)}
          disabled={pending}
          aria-label={`${title} 장바구니 담기`}
          className="rounded-md border border-green-700 px-3 py-1.5 font-medium text-green-700 hover:bg-green-50 disabled:opacity-60"
        >
          장바구니 담기
        </button>
      )}
      <p role="status" className="mt-1">
        {added && (
          <>
            장바구니에 담았습니다.{" "}
            <Link href="/cart" className="font-medium text-green-700 underline">
              장바구니 보기
            </Link>
          </>
        )}
      </p>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
