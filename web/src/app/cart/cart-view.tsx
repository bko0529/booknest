"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { won } from "@/components/book-card";
import { BookCover } from "@/components/book-cover";
import { BundleDiscountNote } from "@/components/bundle-discount-note";
import { ErrorText } from "@/components/field";
import { QuantityForm } from "@/components/quantity-form";
import type { Cart, CartItem } from "@/lib/api";
import { grades, productTypes } from "@/lib/labels";
import { loginPath } from "@/lib/login-path";
import { type ApiError, type ApiResult, deleteJson, getJson, patchJson } from "@/lib/post";

// 살 수 없는 까닭. AVAILABLE이면 살 수 있다.
const problems: Record<Exclude<CartItem["status"], "AVAILABLE">, string> = {
  NOT_ENOUGH_STOCK: "재고가 담은 수량보다 적습니다. 수량을 줄여 주세요.",
  SOLD_OUT: "품절된 상품입니다.",
  HELD: "다른 회원이 거래 중인 상품입니다.",
  SOLD: "판매 완료된 상품입니다.",
  STOPPED: "판매 중지된 상품입니다.",
};

const allItems = (cart: Cart) => cart.groups.flatMap((group) => group.items);
const selectedIds = (cart: Cart) =>
  allItems(cart)
    .filter((item) => item.selected)
    .map((item) => item.productId);

export function CartView({ initialCart }: { initialCart: Cart }) {
  const router = useRouter();
  const [cart, setCart] = useState(initialCart);
  const [selected, setSelected] = useState(() => selectedIds(initialCart));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<{ productId?: number; message: string }>();
  // 빠르게 여러 번 누르면 마지막 요청의 답만 쓴다.
  const lastRequest = useRef(0);

  // Next.js는 다른 화면에 다녀와도 이 화면의 값을 기억한다. 서버에서 새 장바구니를 받으면 그 값으로 바꾼다.
  const [received, setReceived] = useState(initialCart);
  if (received !== initialCart) {
    setReceived(initialCart);
    setCart(initialCart);
    setSelected(selectedIds(initialCart));
    setError(undefined);
  }

  function fail({ code, message }: ApiError, productId?: number) {
    if (code === "LOGIN_REQUIRED") router.push(loginPath("/cart"));
    else setError({ productId, message });
  }

  // 금액은 화면에서 계산하지 않고 서버에서 다시 받는다.
  async function load(next: number[]) {
    const request = ++lastRequest.current;
    setLoading(true);
    const result = await getJson<Cart>(`/api/cart-items?selected=${next.join(",")}`);
    if (request !== lastRequest.current) return;
    setLoading(false);
    if (result.ok) setCart(result.data);
    else fail(result.error);
  }

  function select(next: number[]) {
    setError(undefined);
    setSelected(next);
    void load(next);
  }

  async function change(productId: number, send: () => Promise<ApiResult<unknown>>, next: number[]) {
    setError(undefined);
    setLoading(true);
    const result = await send();
    if (result.ok) return select(next);
    setLoading(false);
    fail(result.error, productId);
  }

  const items = allItems(cart);
  if (items.length === 0) {
    return (
      <p>
        장바구니가 비어 있습니다.{" "}
        <Link href="/books" className="text-green-700 underline">
          도서 검색하기
        </Link>
      </p>
    );
  }

  const available = items.filter((item) => item.status === "AVAILABLE").map((item) => item.productId);
  const chosen = available.filter((id) => selected.includes(id));

  function buy() {
    const lines = items.filter((item) => chosen.includes(item.productId));
    router.push(`/checkout?items=${lines.map((item) => `${item.productId}:${item.quantity}`).join(",")}`);
  }

  return (
    <div className="space-y-8 text-sm">
      <label className="flex w-fit items-center gap-2 font-medium">
        <input
          type="checkbox"
          className="size-5 accent-green-700"
          checked={available.length > 0 && chosen.length === available.length}
          disabled={available.length === 0}
          onChange={(event) => select(event.target.checked ? available : [])}
        />
        전체 선택 ({chosen.length}/{available.length})
      </label>

      {cart.groups.map((group) => (
        <section key={group.sellerId ?? "booknest"}>
          <h2 className="text-base font-bold break-words">
            {group.sellerId === null ? (
              "북네스트 배송"
            ) : (
              <>
                <Link href={`/sellers/${group.sellerId}`} className="underline">
                  {group.sellerNickname}
                </Link>
                님 배송
              </>
            )}
          </h2>
          <div className="mt-1 mb-3 space-y-1 text-neutral-600">
            <p>
              {group.sellerId === null
                ? "상품 금액이 20,000원 이상이면 무료 배송입니다."
                : "같은 판매자의 상품은 배송비를 한 번만 받습니다."}
            </p>
            {group.bundleDiscount !== null && <BundleDiscountNote amount={group.bundleDiscount} />}
          </div>
          <ul className="divide-y divide-neutral-200 border-y border-neutral-200">
            {group.items.map((item) => (
              <Item
                key={item.productId}
                item={item}
                checked={chosen.includes(item.productId)}
                pending={loading}
                error={error?.productId === item.productId ? error.message : undefined}
                onCheck={(checked) =>
                  select(checked ? [...chosen, item.productId] : chosen.filter((id) => id !== item.productId))
                }
                onQuantity={(quantity) =>
                  change(
                    item.productId,
                    () => patchJson(`/api/cart-items/${item.productId}`, { quantity }),
                    // 수량을 고쳐 살 수 있게 되면 함께 선택한다.
                    item.status === "AVAILABLE" ? chosen : [...chosen, item.productId],
                  )
                }
                onRemove={() =>
                  change(
                    item.productId,
                    () => deleteJson(`/api/cart-items/${item.productId}`, {}),
                    chosen.filter((id) => id !== item.productId),
                  )
                }
              />
            ))}
          </ul>
          <p className="mt-3 text-right">
            상품 {won(group.itemsAmount)}
            {group.discountAmount > 0 && ` - 묶음 할인 ${won(group.discountAmount)}`} + 배송비 {won(group.shippingFee)}
          </p>
        </section>
      ))}

      <section aria-busy={loading} className="rounded-md bg-neutral-100 p-5">
        <h2 className="mb-3 text-base font-bold">선택한 상품 {chosen.length}종</h2>
        <dl className={`grid grid-cols-2 gap-y-2 ${loading ? "opacity-50" : ""}`}>
          <dt>상품 금액</dt>
          <dd className="text-right">{won(cart.itemsAmount)}</dd>
          {cart.discountAmount > 0 && (
            <>
              <dt>묶음 할인</dt>
              <dd className="text-right">-{won(cart.discountAmount)}</dd>
            </>
          )}
          <dt>배송비</dt>
          <dd className="text-right">{won(cart.shippingFee)}</dd>
          <dt className="text-base font-bold">합계 금액</dt>
          <dd className="text-right text-base font-bold">{won(cart.totalAmount)}</dd>
        </dl>
        <button
          type="button"
          onClick={buy}
          disabled={loading || chosen.length === 0}
          className="mt-5 w-full rounded-md bg-green-700 px-4 py-3 text-base font-medium text-white hover:bg-green-800 disabled:opacity-60"
        >
          선택 상품 구매
        </button>
        {chosen.length >= 2 && (
          <p className="mt-4 text-center">
            <Link href={`/cart/combination?selected=${chosen.join(",")}`} className="font-medium text-green-700 underline">
              선택한 책으로 제일 싼 조합 찾기
            </Link>
          </p>
        )}
      </section>
      <ErrorText>{error && error.productId === undefined ? error.message : undefined}</ErrorText>
    </div>
  );
}

type ItemProps = {
  item: CartItem;
  checked: boolean;
  pending: boolean;
  error?: string;
  onCheck: (checked: boolean) => void;
  onQuantity: (quantity: number) => void;
  onRemove: () => void;
};

function Item({ item, checked, pending, error, onCheck, onQuantity, onRemove }: ItemProps) {
  const canChangeQuantity = item.type === "NEW" && (item.status === "AVAILABLE" || item.status === "NOT_ENOUGH_STOCK");
  return (
    <li className="flex gap-3 py-4">
      <input
        type="checkbox"
        className="mt-1 size-5 shrink-0 accent-green-700"
        aria-label={`${item.title} 선택`}
        checked={checked}
        disabled={item.status !== "AVAILABLE"}
        onChange={(event) => onCheck(event.target.checked)}
      />
      <div className="w-16 shrink-0">
        <BookCover url={item.coverUrl} />
      </div>
      <div className="min-w-0 flex-1 space-y-1">
        <Link href={`/books/${item.bookId}`} className="font-medium break-words hover:underline">
          {item.title}
        </Link>
        <p className="text-neutral-600">
          {productTypes[item.type]}
          {item.grade && ` · 등급 ${grades[item.grade]}`}
        </p>
        <p>
          <span className="font-bold">{won(item.price * item.quantity)}</span>
          {item.quantity > 1 && ` (${won(item.price)} × ${item.quantity}개)`}
        </p>
        {item.offered && <p className="text-green-700">수락된 가격 제안으로 삽니다.</p>}
        {!item.offered && item.price !== item.priceWhenAdded && (
          <p className="text-amber-800">
            가격이 바뀌었습니다. {won(item.priceWhenAdded)} → {won(item.price)}
          </p>
        )}
        {item.status !== "AVAILABLE" && <p className="text-red-700">{problems[item.status]}</p>}
        <div className="flex flex-wrap items-center gap-3 pt-1">
          {canChangeQuantity && (
            <QuantityForm
              key={item.quantity}
              title={item.title}
              initial={item.quantity}
              buttonText="수량 변경"
              pending={pending}
              onSubmit={onQuantity}
            />
          )}
          <button
            type="button"
            onClick={onRemove}
            disabled={pending}
            aria-label={`${item.title} 삭제`}
            className="py-1.5 underline disabled:opacity-60"
          >
            삭제
          </button>
        </div>
        <ErrorText>{error}</ErrorText>
      </div>
    </li>
  );
}
