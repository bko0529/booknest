"use client";

import { BookSearch } from "@/components/book-search";
import { ErrorText } from "@/components/field";
import { useAddDrafts } from "./use-add-drafts";

// 찾은 책을 누르면 바로 담는다. 여러 권을 이어서 담을 수 있게 결과를 그대로 둔다.
export function AddBook() {
  const { add, error, done, pending } = useAddDrafts();
  return (
    <>
      <BookSearch label="담을 책 찾기 (ISBN 또는 제목). 찾은 책을 누르면 담깁니다." onSelect={(book) => !pending && add([book.isbn])} />
      <ErrorText>{error}</ErrorText>
      <p role="status" className="mt-2 text-sm text-green-700">
        {done}
      </p>
    </>
  );
}
