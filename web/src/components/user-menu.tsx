import Link from "next/link";
import { getMe } from "@/lib/api";
import { LogoutButton } from "./logout-button";

// 로그인 상태에 따라 상단 메뉴를 바꾼다.
export async function UserMenu() {
  const me = await getMe();
  return (
    <div className="flex min-w-0 flex-wrap items-center justify-end gap-x-4 gap-y-2 text-sm font-medium">
      {me ? (
        <>
          {me.role === "ADMIN" && (
            <Link href="/admin/books" className="shrink-0 hover:underline">
              관리자 메뉴
            </Link>
          )}
          <span className="truncate">{me.nickname}님</span>
          <Link href="/cart" className="shrink-0 hover:underline">
            장바구니
          </Link>
          <Link href="/my-page" className="shrink-0 hover:underline">
            마이페이지
          </Link>
          <LogoutButton />
        </>
      ) : (
        <>
          <Link href="/login" className="hover:underline">
            로그인
          </Link>
          <Link href="/signup" className="rounded-md bg-green-700 px-4 py-2 text-white hover:bg-green-800">
            회원가입
          </Link>
        </>
      )}
    </div>
  );
}
