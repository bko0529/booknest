"use client";

import { useState } from "react";
import { BookSearch, ChosenBook } from "@/components/book-search";
import type { FoundBook } from "@/lib/api";
import { ProductForm } from "../product-form";
import { RecentTradePrices } from "./recent-trade-prices";

// 팔 도서를 먼저 고르고, 최근 거래가를 보면서 상품 정보를 입력한다.
export function SellBook() {
  const [book, setBook] = useState<FoundBook>();
  if (!book) return <BookSearch label="팔 도서 찾기 (ISBN 또는 제목)" onSelect={setBook} />;
  return (
    <>
      <ChosenBook book={book} onReset={() => setBook(undefined)} />
      <RecentTradePrices isbn={book.isbn} />
      {/* 등록이 끝나면 도서를 비워서, 다시 들어왔을 때 처음부터 시작하게 한다. */}
      <ProductForm listPrice={book.listPrice} target={{ isbn: book.isbn }} onSaved={() => setBook(undefined)} />
    </>
  );
}
