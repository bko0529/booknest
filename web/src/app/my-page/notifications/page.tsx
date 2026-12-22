import type { Metadata } from "next";
import { Suspense } from "react";
import { Pagination } from "@/components/pagination";
import { getNotifications } from "@/lib/api";
import { NotificationItem } from "./notification-item";
import { ReadAllButton } from "./read-all-button";

export const metadata: Metadata = { title: "알림함 | 북네스트" };

type Props = PageProps<"/my-page/notifications">;

export default function NotificationsPage({ searchParams }: Props) {
  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <h1 className="mb-8 text-2xl font-bold">알림함</h1>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <Notifications searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Notifications({ searchParams }: { searchParams: Props["searchParams"] }) {
  const params = await searchParams;
  const requested = typeof params.page === "string" ? params.page : "1";
  const { notifications, unreadCount, total, page, pageSize } = await getNotifications(
    requested,
    "/my-page/notifications",
  );
  if (total === 0) return <p>받은 알림이 없습니다.</p>;
  return (
    <>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <p className="text-sm text-neutral-600">읽지 않은 알림 {unreadCount.toLocaleString("ko-KR")}개</p>
        {unreadCount > 0 && <ReadAllButton />}
      </div>
      {notifications.length === 0 ? (
        <p>이 페이지에는 알림이 없습니다.</p>
      ) : (
        <ul className="divide-y divide-neutral-200 border-y border-neutral-200">
          {notifications.map((notification) => (
            <li key={notification.id}>
              <NotificationItem notification={notification} />
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-sm text-neutral-600">알림은 90일 동안 보관합니다.</p>
      <Pagination
        page={page}
        pageSize={pageSize}
        total={total}
        href={(value) => `/my-page/notifications?page=${value}`}
      />
    </>
  );
}
