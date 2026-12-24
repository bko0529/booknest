"use client";

import { useRouter } from "next/navigation";
import { IdentityForm } from "@/components/identity-form";
import { patchJson } from "@/lib/post";
import { useDone } from "@/lib/use-done";
import { Done } from "../done";

export function PhoneForm() {
  const router = useRouter();
  const [done, setDone] = useDone();

  async function changePhone(verificationToken: string) {
    const result = await patchJson("/api/users/me/phone", { verificationToken });
    if (!result.ok) return result.error.message;
    setDone("전화번호를 바꿨습니다.");
    // 마이페이지로 돌아갔을 때 새 번호가 보이게 한다.
    router.refresh();
  }

  if (done) return <Done>{done}</Done>;
  return (
    <IdentityForm
      purpose="CHANGE_PHONE"
      description="새 전화번호로 본인인증을 하면 번호가 바뀝니다."
      phoneLabel="새 전화번호"
      onVerified={changePhone}
    />
  );
}
