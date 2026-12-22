"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { postJson } from "@/lib/post";

export function LogoutButton() {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function logout() {
    setPending(true);
    const result = await postJson("/api/auth/logout", {});
    setPending(false);
    if (!result.ok) return alert(result.error.message);
    router.replace("/");
    router.refresh();
  }

  return (
    <button type="button" onClick={logout} disabled={pending} className="shrink-0 hover:underline disabled:opacity-60">
      로그아웃
    </button>
  );
}
