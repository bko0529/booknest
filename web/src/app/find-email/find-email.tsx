"use client";

import Link from "next/link";
import { useState } from "react";
import { IdentityForm } from "@/components/identity-form";
import { postJson } from "@/lib/post";

export function FindEmail() {
  const [maskedEmail, setMaskedEmail] = useState<string | null>(null);

  async function find(verificationToken: string) {
    const result = await postJson<{ maskedEmail: string }>("/api/auth/find-email", { verificationToken });
    if (!result.ok) return result.error.message;
    setMaskedEmail(result.data.maskedEmail);
  }

  if (!maskedEmail) return <IdentityForm purpose="FIND_EMAIL" onVerified={find} />;
  return (
    <div role="status">
      <p>가입한 아이디입니다.</p>
      <p className="mt-2 text-lg font-bold">{maskedEmail}</p>
      <p className="mt-6 flex gap-4 font-medium text-green-700">
        <Link href="/login" className="underline">
          로그인하기
        </Link>
        <Link href="/reset-password" className="underline">
          비밀번호 재설정
        </Link>
      </p>
    </div>
  );
}
