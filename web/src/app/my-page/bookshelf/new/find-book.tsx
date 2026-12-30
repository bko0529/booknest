"use client";

import { useState } from "react";
import { BookSearch, ChosenBook } from "@/components/book-search";
import type { FoundBook } from "@/lib/api";
import { AddButtons } from "./add-buttons";

export function FindBook() {
  const [book, setBook] = useState<FoundBook>();
  if (!book) return <BookSearch label="담을 책 찾기 (ISBN 또는 제목)" onSelect={setBook} />;
  const reset = () => setBook(undefined);
  return (
    <>
      <ChosenBook book={book} onReset={reset} />
      <AddButtons isbn={book.isbn} title={book.title} onAdded={reset} />
    </>
  );
}
