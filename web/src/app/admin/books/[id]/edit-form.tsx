"use client";

import { type FormEvent, useState } from "react";
import { ErrorText, Field, TextArea } from "@/components/field";
import type { AdminBookDetails } from "@/lib/api";
import { patchJson } from "@/lib/post";
import { useReady } from "@/lib/use-ready";
import { CoverPreview } from "../cover-preview";
import { checkCoverUrl, checkPrice, priceHint } from "../rules";

type FieldName = "price" | "coverUrl" | "description" | "toc";

export function EditForm({ book }: { book: AdminBookDetails }) {
  const ready = useReady();
  const [values, setValues] = useState<Record<FieldName, string>>({
    price: book.price.toString(),
    coverUrl: book.coverUrl ?? "",
    description: book.description ?? "",
    toc: book.toc ?? "",
  });
  const [errors, setErrors] = useState<Partial<Record<FieldName | "form", string>>>({});
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(false);

  function change(name: FieldName, value: string) {
    setValues((prev) => ({ ...prev, [name]: value }));
    setErrors((prev) => ({ ...prev, [name]: undefined }));
    setSaved(false);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const invalid = {
      price: checkPrice(values.price, book.listPrice),
      coverUrl: checkCoverUrl(values.coverUrl),
      description: values.description.trim() ? undefined : "책 소개를 입력해 주세요.",
    };
    setErrors(invalid);
    setSaved(false);
    if (Object.values(invalid).some(Boolean)) return;

    setPending(true);
    const result = await patchJson(`/api/admin/books/${book.id}`, { ...values, price: Number(values.price) });
    setPending(false);
    if (result.ok) setSaved(true);
    else setErrors({ form: result.error.message });
  }

  const field = (name: FieldName) => ({ name, value: values[name], error: errors[name], onChange: change });

  return (
    <form method="post" onSubmit={submit} noValidate className="space-y-4">
      <Field {...field("price")} label="판매가 (원)" inputMode="numeric" hint={priceHint(book.listPrice)} />
      <Field {...field("coverUrl")} label="표지 이미지 주소" maxLength={500} />
      <CoverPreview url={values.coverUrl} />
      <TextArea {...field("description")} label="책 소개" rows={5} maxLength={10000} />
      <TextArea {...field("toc")} label="목차 (선택)" rows={5} maxLength={10000} />
      <ErrorText>{errors.form}</ErrorText>
      <p role="status" className="text-sm text-green-700">
        {saved && "수정한 내용을 저장했습니다."}
      </p>
      <button
        type="submit"
        disabled={!ready || pending}
        className="w-full rounded-md bg-green-700 px-4 py-3 font-medium text-white hover:bg-green-800 disabled:opacity-60"
      >
        {pending ? "저장하는 중..." : "저장"}
      </button>
    </form>
  );
}
