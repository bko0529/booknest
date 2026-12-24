"use client";

import { useState } from "react";
import { postJson } from "@/lib/post";

export function LogoutButton() {
  const [pending, setPending] = useState(false);

  async function logout() {
    setPending(true);
    const result = await postJson("/api/auth/logout", {});
    if (!result.ok) {
      setPending(false);
      return alert(result.error.message);
    }
    // router로 옮기면 숨은 화면에 계좌번호 같은 입력 값이 남는다. 페이지를 새로 열어 모두 지운다.
    window.location.replace("/");
  }

  return (
    <button type="button" onClick={logout} disabled={pending} className="shrink-0 hover:underline disabled:opacity-60">
      로그아웃
    </button>
  );
}
