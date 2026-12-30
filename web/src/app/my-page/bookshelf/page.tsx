import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BookCover } from "@/components/book-cover";
import { Pagination } from "@/components/pagination";
import { Tab, Tabs } from "@/components/tab";
import { getShelf, type ShelfItem } from "@/lib/api";
import { readingStatuses } from "@/lib/labels";
import { ReadingDates } from "./reading-dates";

export const metadata: Metadata = { title: "내 책장 | 북네스트" };

type Props = PageProps<"/my-page/bookshelf">;
const path = "/my-page/bookshelf";

export default function BookshelfPage({ searchParams }: Props) {
  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">내 책장</h1>
        <Link href="/my-page/bookshelf/new" className="rounded-md bg-green-700 px-4 py-2 font-medium text-white hover:bg-green-800">
          책 담기
        </Link>
      </div>
      <p className="mb-8 text-sm text-neutral-600">책장과 독서 기록은 나만 볼 수 있습니다.</p>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <Shelf searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Shelf({ searchParams }: Pick<Props, "searchParams">) {
  const params = await searchParams;
  const text = (value: string | string[] | undefined, other: string) => (typeof value === "string" ? value : other);
  const { status, counts, items, page, pageSize } = await getShelf(text(params.status, "READING"), text(params.page, "1"), path);
  return (
    <>
      <Tabs label="읽은 상태">
        {(["READING", "DONE"] as const).map((value) => (
          <Tab key={value} href={`${path}?status=${value}`} selected={value === status}>
            {readingStatuses[value]} {counts[value].toLocaleString("ko-KR")}
          </Tab>
        ))}
      </Tabs>
      {items.length === 0 ? (
        <p>{counts[status] === 0 ? `${readingStatuses[status]}으로 표시한 책이 없습니다.` : "이 페이지에는 책이 없습니다."}</p>
      ) : (
        <ul className="divide-y divide-neutral-200 border-y border-neutral-200">
          {items.map((item) => (
            <ShelfRow key={item.bookId} item={item} />
          ))}
        </ul>
      )}
      <Pagination page={page} pageSize={pageSize} total={counts[status]} href={(value) => `${path}?status=${status}&page=${value}`} />
    </>
  );
}

const ShelfRow = ({ item }: { item: ShelfItem }) => (
  <li className="relative flex gap-3 py-4 text-sm hover:bg-green-50">
    <div className="w-16 shrink-0">
      <BookCover url={item.coverUrl} />
    </div>
    <div className="min-w-0">
      {/* 링크가 줄 전체를 덮게 한다. */}
      <Link href={`/my-page/bookshelf/${item.bookId}`} className="text-base font-medium break-words after:absolute after:inset-0">
        {item.title}
      </Link>
      <p className="break-words text-neutral-600">{item.author}</p>
      <ReadingDates item={item} />
      <p className="text-neutral-600">독서 기록 {item.noteCount.toLocaleString("ko-KR")}개</p>
    </div>
  </li>
);
