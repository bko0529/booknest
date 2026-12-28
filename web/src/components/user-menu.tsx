import Link from "next/link";
import { getMe, getUnreadCount } from "@/lib/api";
import { LogoutButton } from "./logout-button";

// 로그인 상태에 따라 상단 메뉴를 바꾼다.
export async function UserMenu() {
  const [me, unreadCount] = await Promise.all([getMe(), getUnreadCount()]);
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
          <Link href="/my-page/notifications" className="shrink-0 hover:underline">
            알림
            {unreadCount > 0 && (
              <span className="ml-1 rounded-full bg-green-700 px-1.5 py-0.5 text-xs text-white">
                <span className="sr-only">읽지 않음 </span>
                {unreadCount.toLocaleString("ko-KR")}
              </span>
            )}
          </Link>
          <Link href="/cart" className="shrink-0 hover:underline">
            장바구니
          </Link>
          <Link href="/buyback" className="shrink-0 hover:underline">
            책 팔기
          </Link>
          <Link href="/my-shop" className="shrink-0 hover:underline">
            내 상점
          </Link>
          <Link href="/my-page" className="shrink-0 hover:underline">
            마이페이지
          </Link>
          <Link href="/support" className="shrink-0 hover:underline">
            고객센터
          </Link>
          <LogoutButton />
        </>
      ) : (
        <>
          <Link href="/support" className="hover:underline">
            고객센터
          </Link>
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
