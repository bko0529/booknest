"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";
import { ErrorText, Field, Select, TextArea } from "@/components/field";
import { ImageInput } from "@/components/image-input";
import type { Inquiry, InquiryTargets, SupportCategory } from "@/lib/api";
import { formatDate } from "@/lib/format-date";
import { supportCategories } from "@/lib/labels";
import { postForm, putForm } from "@/lib/post";
import { useReady } from "@/lib/use-ready";

type Values = { category: string; title: string; content: string; target: string };
type Errors = Partial<Record<keyof Values | "images" | "form", string>>;

const empty: Values = { category: "", title: "", content: "", target: "" };
const categoryOptions = Object.entries(supportCategories).map(([value, label]) => ({ value, label }));

// 유형에 맞는 내역만 고를 수 있다. 서버도 다시 확인한다.
function targetOptions(category: string, { orderItems, buybacks }: InquiryTargets) {
  switch (category as SupportCategory) {
    case "BUYBACK":
      return buybacks.map((buyback) => ({
        value: String(buyback.id),
        label: `${buyback.title} (${formatDate(buyback.createdAt)} 신청)`,
      }));
    case "ORDER":
    case "RETURN":
      return orderItems
        .filter((item) => item.bought)
        .map((item) => ({ value: String(item.id), label: `${item.title} (${formatDate(item.orderedAt)} 주문)` }));
    case "MEMBER_TRADE":
      return orderItems
        .filter((item) => item.memberTrade)
        .map((item) => ({
          value: String(item.id),
          label: `[${item.bought ? "산 책" : "판 책"}] ${item.title} (${formatDate(item.orderedAt)} 주문)`,
        }));
    default:
      return [];
  }
}

// inquiry가 있으면 수정, 없으면 등록
export function InquiryForm({ targets, inquiry }: { targets: InquiryTargets; inquiry?: Inquiry }) {
  const router = useRouter();
  const ready = useReady();
  const [pending, startTransition] = useTransition();
  const [values, setValues] = useState<Values>(
    inquiry
      ? { ...inquiry, target: inquiry.target ? String(inquiry.target.id) : "" }
      : empty,
  );
  const [savedUrls, setSavedUrls] = useState(inquiry?.imageUrls ?? []);
  const [images, setImages] = useState<File[]>([]);
  const [errors, setErrors] = useState<Errors>({});

  const options = targetOptions(values.category, targets);
  // 목록에 없는 오래된 내역을 첨부했으면 그대로 남길 수 있게 넣는다.
  const attached = inquiry?.target;
  if (attached && values.category === inquiry.category && !options.some((option) => option.value === String(attached.id))) {
    options.push({ value: String(attached.id), label: attached.title });
  }

  function change(name: keyof Values, value: string) {
    // 유형이 바뀌면 첨부한 내역이 맞지 않을 수 있으므로 비운다.
    setValues((prev) => ({ ...prev, [name]: value, ...(name === "category" && { target: "" }) }));
    setErrors((prev) => ({ ...prev, [name]: undefined, form: undefined }));
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const found: Errors = {};
    if (!values.category) found.category = "문의 유형을 선택해 주세요.";
    if (!values.title.trim()) found.title = "제목을 입력해 주세요.";
    if (!values.content.trim()) found.content = "내용을 입력해 주세요.";
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    const form = new FormData();
    form.append("category", values.category);
    form.append("title", values.title);
    form.append("content", values.content);
    form.append(values.category === "BUYBACK" ? "buybackRequestId" : "orderItemId", values.target);
    for (const url of savedUrls) form.append("keepImageUrls", url);
    for (const image of images) form.append("images", image);
    startTransition(async () => {
      const result = inquiry
        ? await putForm<null>(`/api/inquiries/${inquiry.id}`, form)
        : await postForm<{ id: number }>("/api/inquiries", form);
      if (!result.ok) return setErrors({ form: result.error.message });
      const id = inquiry?.id ?? result.data!.id;
      startTransition(() => {
        // 화면을 떠나도 상태가 남으므로, 다시 들어왔을 때 빈 폼이 나오게 비운다.
        if (!inquiry) {
          setValues(empty);
          setImages([]);
        }
        router.push(`/support/inquiries/${id}`);
        router.refresh();
      });
    });
  }

  return (
    <form method="post" onSubmit={submit} noValidate className="space-y-5">
      <Select
        name="category"
        label="문의 유형"
        value={values.category}
        error={errors.category}
        options={categoryOptions}
        onChange={change}
      />
      {options.length > 0 && (
        <Select
          name="target"
          label="관련 내역 (선택)"
          value={values.target}
          hint="고르면 더 빨리 확인할 수 있습니다. 최근 내역 50개까지 나옵니다."
          options={options}
          onChange={change}
        />
      )}
      <Field
        name="title"
        label="제목"
        value={values.title}
        error={errors.title}
        autoComplete="off"
        maxLength={100}
        onChange={change}
      />
      <TextArea
        name="content"
        label="내용"
        value={values.content}
        error={errors.content}
        hint={`${values.content.length} / 1,000자`}
        rows={8}
        maxLength={1000}
        onChange={change}
      />
      <ImageInput
        label="사진 (선택)"
        images={images}
        error={errors.images}
        savedUrls={savedUrls}
        onRemoveSaved={(url) => {
          setSavedUrls((prev) => prev.filter((other) => other !== url));
          setErrors((prev) => ({ ...prev, images: undefined }));
        }}
        onChange={(next, error) => {
          setImages(next);
          setErrors((prev) => ({ ...prev, images: error }));
        }}
      />
      <ErrorText>{errors.form}</ErrorText>
      <button
        type="submit"
        disabled={!ready || pending}
        className="w-full rounded-md bg-green-700 px-4 py-2 font-medium text-white hover:bg-green-800 disabled:opacity-60"
      >
        {pending ? "저장하는 중..." : inquiry ? "수정하기" : "문의 등록"}
      </button>
    </form>
  );
}
