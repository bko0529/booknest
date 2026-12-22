"use client";

import { type FormEvent, useRef, useState } from "react";
import { ErrorText, Field, Select, TextArea } from "@/components/field";
import type { Category } from "@/lib/api";
import { postJson } from "@/lib/post";
import { type Errors, type FieldName, isCoverUrl, lowestPrice, validateBook, type Values } from "./validate";

export type BookInfo = {
  isbn: string;
  title: string;
  author: string;
  publisher: string;
  publishedDate: string | null;
  listPrice: number;
  coverUrl: string | null;
  categoryId: number | null;
  description: string | null;
  toc: string | null;
};

type Props = { info: BookInfo; categories: Category[]; onRegistered: (title: string) => void };

export function BookForm({ info, categories, onRegistered }: Props) {
  const formRef = useRef<HTMLFormElement>(null);
  const [values, setValues] = useState<Values>({
    title: info.title,
    author: info.author,
    publisher: info.publisher,
    publishedDate: info.publishedDate ?? "",
    categoryId: info.categoryId?.toString() ?? "",
    coverUrl: info.coverUrl ?? "",
    listPrice: info.listPrice.toString(),
    price: "",
    description: info.description ?? "",
    toc: info.toc ?? "",
    stock: "",
  });
  const [errors, setErrors] = useState<Errors>({});
  const [pending, setPending] = useState(false);

  function change(name: FieldName, value: string) {
    setValues((prev) => ({ ...prev, [name]: value }));
    setErrors((prev) => ({ ...prev, [name]: undefined }));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const invalid = validateBook(values);
    setErrors(invalid);
    const first = (Object.keys(values) as FieldName[]).find((name) => invalid[name]);
    if (first) {
      formRef.current?.querySelector<HTMLElement>(`#${first}`)?.focus();
      return;
    }

    setPending(true);
    const result = await postJson("/api/admin/books", {
      ...values,
      isbn: info.isbn,
      categoryId: Number(values.categoryId),
      listPrice: Number(values.listPrice),
      price: Number(values.price),
      stock: Number(values.stock),
    });
    setPending(false);
    if (result.ok) onRegistered(values.title.trim());
    else setErrors({ form: result.error.message });
  }

  const field = (name: FieldName) => ({ name, value: values[name], error: errors[name], onChange: change });
  const listPrice = Number(values.listPrice);
  const priceHint =
    listPrice > 0
      ? `${lowestPrice(listPrice).toLocaleString("ko-KR")}원~${listPrice.toLocaleString("ko-KR")}원 (정가의 90% 이상)`
      : undefined;
  const coverUrl = values.coverUrl.trim();

  return (
    <form ref={formRef} method="post" onSubmit={submit} noValidate className="space-y-4">
      <Field {...field("title")} label="제목" maxLength={200} />
      <Field {...field("author")} label="저자" maxLength={100} />
      <Field {...field("publisher")} label="출판사" maxLength={100} />
      <Field {...field("publishedDate")} label="출간일" type="date" />
      <Select
        {...field("categoryId")}
        label="카테고리"
        options={categories.map(({ id, name }) => ({ value: id.toString(), label: name }))}
      />
      <Field {...field("coverUrl")} label="표지 이미지 주소" maxLength={500} />
      {isCoverUrl(coverUrl) && (
        // 관리자가 넣은 어떤 주소든 미리 보여줘야 해서 next/image 대신 img를 쓴다.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={coverUrl} alt="표지 미리보기" className="h-44 rounded border border-neutral-200" />
      )}
      <Field {...field("listPrice")} label="정가 (원)" inputMode="numeric" />
      <Field {...field("price")} label="판매가 (원)" inputMode="numeric" hint={priceHint} />
      <TextArea {...field("description")} label="책 소개" rows={5} maxLength={10000} />
      <TextArea {...field("toc")} label="목차 (선택)" rows={5} maxLength={10000} />
      <Field {...field("stock")} label="재고 수량 (권)" inputMode="numeric" />
      <ErrorText>{errors.form}</ErrorText>
      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-md bg-green-700 px-4 py-3 font-medium text-white hover:bg-green-800 disabled:opacity-60"
      >
        {pending ? "등록하는 중..." : "도서 등록"}
      </button>
    </form>
  );
}
