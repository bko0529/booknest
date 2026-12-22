"use client";

import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Notification } from "@/lib/api";
import { formatDate } from "@/lib/format-date";
import { patchJson } from "@/lib/post";

// 누르면 읽음으로 바꾸고 관련 화면으로 간다.
export function NotificationItem({ notification }: { notification: Notification }) {
  const { id, title, content, linkPath, read, createdAt } = notification;
  const router = useRouter();

  // 화면 이동을 기다리게 하지 않는다. 읽음으로 바꾸지 못하면 읽지 않은 알림으로 남는다.
  async function markRead() {
    if (read) return;
    const result = await patchJson(`/api/notifications/${id}`, {});
    // 상단 메뉴의 읽지 않은 알림 수도 함께 바뀐다.
    if (result.ok) router.refresh();
  }

  const className = "block w-full px-2 py-4 text-left hover:bg-neutral-50";
  const body = (
    <>
      <span className="flex items-baseline justify-between gap-4">
        <span className={read ? "text-neutral-600" : "font-bold"}>
          {!read && <span className="mr-2 text-sm text-green-700">새 알림</span>}
          {title}
        </span>
        <span className="shrink-0 text-sm text-neutral-600">{formatDate(createdAt)}</span>
      </span>
      <span className={`mt-1 block text-sm break-words ${read ? "text-neutral-600" : ""}`}>{content}</span>
    </>
  );
  return linkPath ? (
    <Link href={linkPath as Route} onClick={markRead} className={className}>
      {body}
    </Link>
  ) : (
    <button type="button" onClick={markRead} className={className}>
      {body}
    </button>
  );
}
