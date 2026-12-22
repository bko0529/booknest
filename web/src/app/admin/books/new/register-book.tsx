"use client";

import { type FormEvent, useState } from "react";
import { ErrorText, Field } from "@/components/field";
import type { Category } from "@/lib/api";
import { getJson } from "@/lib/post";
import { useReady } from "@/lib/use-ready";
import { BookForm, type BookInfo } from "./book-form";

// ISBN으로 기본 정보를 불러온 뒤 나머지를 입력한다.
export function RegisterBook({ categories }: { categories: Category[] }) {
  const ready = useReady();
  const [isbn, setIsbn] = useState("");
  const [isbnError, setIsbnError] = useState<string>();
  const [formError, setFormError] = useState<string>();
  const [pending, setPending] = useState(false);
  const [info, setInfo] = useState<BookInfo | null>(null);
  const [registered, setRegistered] = useState<string | null>(null);

  async function lookUp(event: FormEvent) {
    event.preventDefault();
    const value = isbn.trim();
    setFormError(undefined);
    setRegistered(null);
    setInfo(null);
    if (!/^\d{13}$/.test(value)) return setIsbnError("ISBN은 13자리 숫자로 입력해 주세요.");

    setIsbnError(undefined);
    setPending(true);
    const result = await getJson<BookInfo>(`/api/admin/book-infos/${value}`);
    setPending(false);
    if (result.ok) setInfo(result.data);
    else setFormError(result.error.message);
  }

  function finish(title: string) {
    setRegistered(title);
    setInfo(null);
    setIsbn("");
  }

  return (
    <div className="space-y-8">
      <form method="post" onSubmit={lookUp} noValidate className="space-y-3">
        <Field
          name="isbn"
          label="ISBN"
          value={isbn}
          error={isbnError}
          hint="책 뒷면의 13자리 숫자를 하이픈(-) 없이 입력해 주세요."
          inputMode="numeric"
          autoComplete="off"
          onChange={(_name, value) => {
            setIsbn(value);
            setIsbnError(undefined);
            // 불러온 책과 다른 ISBN이 되므로 아래 입력칸을 닫는다.
            setInfo(null);
          }}
        />
        <ErrorText>{formError}</ErrorText>
        <button
          type="submit"
          disabled={!ready || pending}
          className="w-full rounded-md border border-green-700 px-4 py-2 font-medium text-green-700 hover:bg-green-50 disabled:opacity-60"
        >
          {pending ? "불러오는 중..." : "도서 정보 불러오기"}
        </button>
      </form>
      <p role="status" className="font-medium text-green-700">
        {registered && `「${registered}」을(를) 등록했습니다.`}
      </p>
      {info && <BookForm key={info.isbn} info={info} categories={categories} onRegistered={finish} />}
    </div>
  );
}
