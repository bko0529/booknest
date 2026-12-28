"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";
import { ErrorText, TextArea } from "@/components/field";
import { ImageInput } from "@/components/image-input";
import { postForm } from "@/lib/post";
import { useReady } from "@/lib/use-ready";

// 등록하면 상태가 바뀌어 이 폼은 사라진다.
export function ReplyForm({ id }: { id: number }) {
  const router = useRouter();
  const ready = useReady();
  const [pending, startTransition] = useTransition();
  const [reply, setReply] = useState("");
  const [images, setImages] = useState<File[]>([]);
  const [errors, setErrors] = useState<{ reply?: string; images?: string; form?: string }>({});

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!reply.trim()) return setErrors({ reply: "소명 내용을 입력해 주세요." });
    if (!confirm("소명을 등록할까요? 등록한 뒤에는 고칠 수 없습니다.")) return;
    setErrors({});
    const form = new FormData();
    form.append("reply", reply);
    for (const image of images) form.append("images", image);
    startTransition(async () => {
      const result = await postForm(`/api/disputes/${id}/reply`, form);
      if (!result.ok) setErrors({ form: result.error.message });
      else router.refresh();
    });
  }

  return (
    <form method="post" onSubmit={submit} noValidate className="mt-8 space-y-5 border-t border-neutral-200 pt-6">
      <h2 className="text-lg font-bold">소명 등록</h2>
      <TextArea
        name="reply"
        label="소명 내용"
        value={reply}
        error={errors.reply}
        hint={`${reply.length} / 500자 (구매 회원에게도 보입니다)`}
        rows={5}
        maxLength={500}
        onChange={(_name, value) => {
          setReply(value);
          setErrors((prev) => ({ ...prev, reply: undefined }));
        }}
      />
      <ImageInput
        label="사진 (선택)"
        images={images}
        error={errors.images}
        max={5}
        onChange={(next, error) => {
          setImages(next);
          setErrors((prev) => ({ ...prev, images: error }));
        }}
      />
      <ErrorText>{errors.form}</ErrorText>
      <button
        type="submit"
        disabled={!ready || pending}
        className="rounded-md bg-green-700 px-4 py-2 font-medium text-white hover:bg-green-800 disabled:opacity-60"
      >
        {pending ? "등록하는 중..." : "소명 등록하기"}
      </button>
    </form>
  );
}
