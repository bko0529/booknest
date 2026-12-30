"use client";

import Link from "next/link";
import { type KeyboardEvent, type ReactNode, Suspense, useRef, useState } from "react";
import { AddToCart } from "@/components/add-to-cart";
import { won } from "@/components/book-card";
import { OwnerNote } from "@/components/owner-note";
import type { BookDetail, MyOffer } from "@/lib/api";
import { grades, productTypes } from "@/lib/labels";
import { OfferPrice } from "./offer-price";
import { ReportProduct, type Viewer } from "./report-product";

type SaleType = keyof typeof productTypes;
const types: SaleType[] = ["NEW", "BUYBACK", "MEMBER"];
const spineColors: Record<SaleType, string> = { NEW: "bg-green-800", BUYBACK: "bg-amber-900", MEMBER: "bg-sky-900" };

type Props = { book: BookDetail; viewer: Promise<Viewer>; offers: Promise<MyOffer[]> };

// 책 세 권을 나란히 꽂은 모양으로 가격을 비교한다. 책등을 누르면 그 유형의 판매 목록이 나온다.
export function SaleTabs({ book, viewer, offers }: Props) {
  // 목록은 서버에서 낮은 가격순으로 온다. 지금 살 수 없으면 null
  const lowest: Record<SaleType, number | null> = {
    NEW: book.newProduct?.status === "ON_SALE" ? book.newProduct.price : null,
    BUYBACK: book.buybackProducts[0]?.price ?? null,
    MEMBER: book.memberProducts[0]?.price ?? null,
  };
  const prices = types.map((type) => lowest[type]).filter((price) => price !== null);
  const best = prices.length > 0 ? Math.min(...prices) : null;
  const [selected, setSelected] = useState<SaleType>(types.find((type) => best !== null && lowest[type] === best) ?? "NEW");
  const spines = useRef<Partial<Record<SaleType, HTMLButtonElement | null>>>({});

  // 탭 안에서는 화살표 키로 옮겨 다닌다.
  function move(event: KeyboardEvent) {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const next = types[(types.indexOf(selected) + step + types.length) % types.length];
    setSelected(next);
    spines.current[next]?.focus();
  }

  return (
    <div className="flex flex-col gap-8 sm:flex-row">
      <div role="tablist" aria-label="판매 유형" onKeyDown={move} className="flex shrink-0 items-end gap-1 self-start border-b-4 border-neutral-300">
        {types.map((type) => {
          const price = lowest[type];
          const soldOut = type === "NEW" && book.newProduct?.status === "SOLD_OUT";
          return (
            <button
              key={type}
              ref={(element) => {
                spines.current[type] = element;
              }}
              type="button"
              role="tab"
              id={`tab-${type}`}
              aria-selected={selected === type}
              aria-controls="sale-panel"
              tabIndex={selected === type ? 0 : -1}
              onClick={() => setSelected(type)}
              className={`flex w-24 flex-col items-center justify-between rounded-t-sm px-1 py-3 text-white ${
                price === null ? "bg-neutral-600" : spineColors[type]
              } ${selected === type ? "h-56 underline underline-offset-4" : "h-48 opacity-85 hover:opacity-100"}`}
            >
              <span className="text-lg font-bold [writing-mode:vertical-rl]">{productTypes[type]}</span>
              <span className="text-sm">
                {price !== null && price === best && <span className="block text-xs font-bold">최저가</span>}
                {price !== null ? won(price) : soldOut ? "품절" : "없음"}
              </span>
            </button>
          );
        })}
      </div>
      <div role="tabpanel" id="sale-panel" aria-labelledby={`tab-${selected}`} tabIndex={0} className="min-w-0 flex-1">
        <h3 className="mb-3 font-bold">{productTypes[selected]}</h3>
        <SaleList type={selected} book={book} viewer={viewer} offers={offers} />
      </div>
    </div>
  );
}

function SaleList({ type, book, viewer, offers }: Props & { type: SaleType }) {
  if (type === "NEW") {
    if (!book.newProduct) return <Empty>지금 판매하는 새 책이 없습니다.</Empty>;
    const { id, price, status } = book.newProduct;
    return (
      <List>
        <Row
          price={price}
          action={status === "ON_SALE" && <AddToCart bookId={book.id} productId={id} title={`${book.title} 새 책`} withQuantity />}
        >
          {status === "ON_SALE" ? "재고 있음" : <span className="text-red-700">품절</span>}
        </Row>
      </List>
    );
  }
  if (type === "BUYBACK") {
    if (book.buybackProducts.length === 0) return <Empty>판매 중인 직매입 중고가 없습니다.</Empty>;
    return (
      <List>
        {book.buybackProducts.map((product) => (
          <Row
            key={product.id}
            price={product.price}
            action={
              <AddToCart
                bookId={book.id}
                productId={product.id}
                title={`${book.title} 직매입 중고 ${grades[product.grade]} ${won(product.price)}`}
              />
            }
          >
            등급 {grades[product.grade]}
          </Row>
        ))}
      </List>
    );
  }
  if (book.memberProducts.length === 0) return <Empty>판매 중인 회원 중고가 없습니다.</Empty>;
  return (
    <List>
      {book.memberProducts.map((product) => (
        <Row
          key={product.id}
          price={product.price}
          note={product.shippingFee > 0 ? `배송비 ${won(product.shippingFee)}` : "무료 배송"}
          action={
            <>
              <AddToCart
                bookId={book.id}
                productId={product.id}
                title={`${book.title} ${product.sellerNickname}님의 중고 ${won(product.price)}`}
              />
              <Suspense>
                <OfferPrice bookId={book.id} product={product} viewer={viewer} offers={offers} />
              </Suspense>
              <div className="mt-2 flex flex-wrap items-start gap-x-4 gap-y-1">
                <Link
                  href={`/products/${product.id}/questions`}
                  aria-label={`${product.sellerNickname}님의 중고 ${won(product.price)} 질문 ${product.questionCount}개 보기`}
                  className="text-green-700 underline"
                >
                  질문 {product.questionCount.toLocaleString("ko-KR")}개
                </Link>
                <Suspense>
                  <ReportProduct bookId={book.id} product={product} viewer={viewer} />
                </Suspense>
              </div>
            </>
          }
        >
          <p>등급 {grades[product.grade]}</p>
          <p className="break-words text-neutral-600">
            <Link href={`/sellers/${product.sellerId}`} className="underline">
              {product.sellerNickname}
            </Link>{" "}
            ·{" "}
            {product.sellerRating === null ? "판매자 평점 없음" : `판매자 평점 ${product.sellerRating.toFixed(1)}`}
          </p>
          {product.ownerNote && <OwnerNote>{product.ownerNote}</OwnerNote>}
          {product.description && <p className="mt-1 break-words whitespace-pre-line">{product.description}</p>}
          {product.imageUrls && product.imageUrls.length > 0 && (
            <ul className="mt-2 flex flex-wrap gap-2">
              {product.imageUrls.map((url, index) => (
                <li key={url}>
                  <a href={url} target="_blank" rel="noopener noreferrer">
                    {/* 회원이 올린 사진 주소라서 next/image 대신 img를 쓴다. */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={url}
                      alt={`${product.sellerNickname}님의 상품 사진 ${index + 1} 크게 보기`}
                      loading="lazy"
                      className="size-14 rounded border border-neutral-200 object-cover"
                    />
                  </a>
                </li>
              ))}
            </ul>
          )}
        </Row>
      ))}
    </List>
  );
}

const Empty = ({ children }: { children: string }) => <p className="text-sm text-neutral-600">{children}</p>;

const List = ({ children }: { children: ReactNode }) => (
  <ul className="divide-y divide-neutral-200 border-y border-neutral-200 text-sm">{children}</ul>
);

type RowProps = { price: number; note?: string; action?: ReactNode; children: ReactNode };

function Row({ price, note, action, children }: RowProps) {
  return (
    <li className="py-3">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">{children}</div>
        <div className="shrink-0 text-right">
          <p className="font-bold">{won(price)}</p>
          {note && <p className="text-neutral-600">{note}</p>}
        </div>
      </div>
      {action}
    </li>
  );
}
