"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";
import { AiDescription, AiGrade } from "@/components/ai-photos";
import { won } from "@/components/book-card";
import { ErrorText, Field, Select, TextArea } from "@/components/field";
import { ImageInput } from "@/components/image-input";
import type { MyProduct } from "@/lib/api";
import { grades } from "@/lib/labels";
import { postForm, putForm } from "@/lib/post";
import { useReady } from "@/lib/use-ready";

const MAX_IMAGES = 5;
const MAX_SHIPPING_FEE = 4000;
const gradeOptions = Object.entries(grades).map(([value, label]) => ({ value, label }));

type Values = { grade: string; description: string; ownerNote: string; price: string; shippingFee: string };
type Errors = Partial<Record<keyof Values | "images" | "form", string>>;

// 서버도 같은 규칙으로 다시 검사한다.
function check(values: Values, imageCount: number, listPrice: number): Errors {
  const errors: Errors = {};
  if (!values.grade) errors.grade = "등급을 선택해 주세요.";
  if (!values.description.trim()) errors.description = "상태 설명을 입력해 주세요.";
  if (imageCount === 0) errors.images = "상품 사진을 1장 이상 올려 주세요.";
  const price = Number(values.price);
  if (!/^\d+$/.test(values.price) || price === 0) errors.price = "판매가를 숫자로 입력해 주세요.";
  else if (price > listPrice) errors.price = `판매가는 정가(${won(listPrice)})보다 높을 수 없습니다.`;
  else if (price % 100 !== 0) errors.price = "판매가를 100원 단위로 입력해 주세요.";
  if (!/^\d+$/.test(values.shippingFee) || Number(values.shippingFee) > MAX_SHIPPING_FEE) {
    errors.shippingFee = "배송비를 0원부터 4,000원까지 입력해 주세요.";
  }
  return errors;
}

type Props = {
  listPrice: number;
  // product가 있으면 수정, isbn이 있으면 등록
  target: { product: MyProduct } | { isbn: string; grade?: MyProduct["grade"] };
  onSaved?: () => void;
};

export function ProductForm({ listPrice, target, onSaved }: Props) {
  const product = "product" in target ? target.product : undefined;
  const router = useRouter();
  const ready = useReady();
  const [pending, startTransition] = useTransition();
  const [values, setValues] = useState<Values>({
    grade: "isbn" in target ? (target.grade ?? "") : target.product.grade,
    description: product?.description ?? "",
    ownerNote: product?.ownerNote ?? "",
    price: product ? String(product.price) : "",
    shippingFee: product ? String(product.shippingFee) : "",
  });
  const [savedUrls, setSavedUrls] = useState(product?.imageUrls ?? []);
  const [acceptsOffers, setAcceptsOffers] = useState(product?.acceptsOffers ?? false);
  const [images, setImages] = useState<File[]>([]);
  const [errors, setErrors] = useState<Errors>({});

  function change(name: keyof Values, value: string) {
    setValues((prev) => ({ ...prev, [name]: value }));
    setErrors((prev) => ({ ...prev, [name]: undefined }));
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = { ...values, price: values.price.trim(), shippingFee: values.shippingFee.trim() };
    const found = check(trimmed, savedUrls.length + images.length, listPrice);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    const form = new FormData();
    for (const [name, value] of Object.entries(trimmed)) form.append(name, value);
    form.append("acceptsOffers", String(acceptsOffers));
    if ("isbn" in target) form.append("isbn", target.isbn);
    for (const url of savedUrls) form.append("keepImageUrls", url);
    for (const image of images) form.append("images", image);
    startTransition(async () => {
      const result = product
        ? await putForm(`/api/member-products/${product.id}`, form)
        : await postForm("/api/member-products", form);
      if (!result.ok) return setErrors({ form: result.error.message });
      startTransition(() => {
        onSaved?.();
        router.push("/my-shop");
        router.refresh();
      });
    });
  }

  return (
    <form method="post" onSubmit={submit} noValidate className="space-y-5">
      <ImageInput
        label="상품 사진"
        images={images}
        error={errors.images}
        max={MAX_IMAGES}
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
      <Select name="grade" label="등급" value={values.grade} error={errors.grade} options={gradeOptions} onChange={change} />
      {!product && <AiGrade images={images} />}
      <TextArea
        name="description"
        label="상태 설명"
        value={values.description}
        error={errors.description}
        hint={`구매자에게 보입니다. 접힘, 낙서, 얼룩을 적어 주세요. ${values.description.length} / 500자`}
        rows={5}
        maxLength={500}
        onChange={change}
      />
      {!product && (
        <AiDescription
          images={images}
          written={values.description.trim() !== ""}
          onDraft={(description) => change("description", description)}
        />
      )}
      <Field
        name="ownerNote"
        label="다음 주인에게 남기는 한 줄 (선택)"
        value={values.ownerNote}
        error={errors.ownerNote}
        hint={`상품 목록에 보입니다. 연락처는 적을 수 없습니다. ${values.ownerNote.length} / 100자`}
        autoComplete="off"
        maxLength={100}
        onChange={change}
      />
      <Field
        name="price"
        label="판매가 (원)"
        value={values.price}
        error={errors.price}
        hint={`정가 ${won(listPrice)} 이하, 100원 단위`}
        inputMode="numeric"
        autoComplete="off"
        maxLength={8}
        onChange={change}
      />
      <Field
        name="shippingFee"
        label="배송비 (원)"
        value={values.shippingFee}
        error={errors.shippingFee}
        hint="0원부터 4,000원까지. 0원이면 무료 배송입니다."
        inputMode="numeric"
        autoComplete="off"
        maxLength={5}
        onChange={change}
      />
      <label className="flex items-start gap-2">
        <input
          type="checkbox"
          checked={acceptsOffers}
          onChange={(event) => setAcceptsOffers(event.target.checked)}
          className="mt-1 size-4 shrink-0 accent-green-700"
        />
        <span>
          가격 제안 받기
          <span className="block text-sm break-keep text-neutral-600">
            다른 회원이 판매가의 50% 이상으로 가격을 제안할 수 있습니다. 수락하거나 거절할 수 있습니다.
          </span>
          {product && product.acceptsOffers && (
            <span className="block text-sm break-keep text-neutral-600">판매가를 바꾸면 답하지 않은 제안은 만료됩니다.</span>
          )}
        </span>
      </label>
      <ErrorText>{errors.form}</ErrorText>
      <button
        type="submit"
        disabled={!ready || pending}
        className="w-full rounded-md bg-green-700 px-4 py-2 font-medium text-white hover:bg-green-800 disabled:opacity-60"
      >
        {pending ? "저장하는 중..." : product ? "수정하기" : "판매 등록하기"}
      </button>
    </form>
  );
}
