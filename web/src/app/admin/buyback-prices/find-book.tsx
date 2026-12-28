"use client";

import { useRouter } from "next/navigation";
import { BookSearch } from "@/components/book-search";

export function FindBook() {
  const router = useRouter();
  return (
    <BookSearch
      label="매입가를 설정할 도서 찾기 (ISBN 또는 제목)"
      onSelect={(book) => router.push(`/admin/buyback-prices/${book.isbn}`)}
    />
  );
}
