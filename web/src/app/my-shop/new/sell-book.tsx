"use client";

import { useState } from "react";
import { BookSearch, ChosenBook } from "@/components/book-search";
import type { Chosen } from "@/lib/api";
import { ProductForm } from "../product-form";
import { RecentTradePrices } from "./recent-trade-prices";

// 팔 도서를 먼저 고르고, 최근 거래가를 보면서 상품 정보를 입력한다.
// 가격 비교 화면에서 왔으면 도서와 등급이 이미 골라져 있다.
export function SellBook({ initial }: { initial?: Chosen }) {
  const [chosen, setChosen] = useState(initial);
  if (!chosen) return <BookSearch label="팔 도서 찾기 (ISBN 또는 제목)" onSelect={(book) => setChosen({ book })} />;
  const { book, grade } = chosen;
  return (
    <>
      <ChosenBook book={book} onReset={() => setChosen(undefined)} />
      <RecentTradePrices isbn={book.isbn} />
      {/* 등록이 끝나면 도서를 비워서, 다시 들어왔을 때 처음부터 시작하게 한다. */}
      <ProductForm listPrice={book.listPrice} target={{ isbn: book.isbn, grade }} onSaved={() => setChosen(undefined)} />
    </>
  );
}
