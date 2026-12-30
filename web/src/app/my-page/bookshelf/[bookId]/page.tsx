import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BookCover } from "@/components/book-cover";
import { getShelfItem } from "@/lib/api";
import { NoteForm } from "./note-form";
import { NoteItem } from "./note-item";
import { ReadingForm } from "./reading-form";
import { RemoveBook } from "./remove-book";

export const metadata: Metadata = { title: "독서 기록 | 북네스트" };

type Props = PageProps<"/my-page/bookshelf/[bookId]">;

export default function ShelfItemPage({ params }: Pick<Props, "params">) {
  return (
    <main className="mx-auto max-w-2xl px-6 py-12">
      <p className="mb-4 text-sm">
        <Link href="/my-page/bookshelf" className="underline">
          내 책장
        </Link>
      </p>
      <h1 className="mb-6 text-2xl font-bold">독서 기록</h1>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <Content params={params} />
      </Suspense>
    </main>
  );
}

async function Content({ params }: Pick<Props, "params">) {
  const { bookId } = await params;
  const item = await getShelfItem(bookId, `/my-page/bookshelf/${bookId}`);
  if (!item) notFound();
  return (
    <>
      <section className="flex gap-4">
        <div className="w-24 shrink-0">
          <BookCover url={item.coverUrl} />
        </div>
        <div className="min-w-0 text-sm">
          <Link href={`/books/${item.bookId}`} className="text-lg font-bold break-words hover:underline">
            {item.title}
          </Link>
          <p className="mb-3 break-words text-neutral-600">{item.author}</p>
          {item.status === "DONE" && (
            <p className="mb-2">
              <Link href={`/sell?isbn=${item.isbn}`} className="font-medium text-green-700 underline">
                다 읽은 책 팔기 (가격 비교)
              </Link>
            </p>
          )}
          <RemoveBook bookId={item.bookId} title={item.title} noteCount={item.notes.length} />
        </div>
      </section>
      <section className="mt-8">
        <h2 className="mb-3 text-lg font-bold">읽은 상태</h2>
        <ReadingForm key={item.bookId} item={item} />
      </section>
      <section className="mt-10">
        <h2 className="mb-3 text-lg font-bold">기록 쓰기</h2>
        <NoteForm key={item.bookId} bookId={item.bookId} />
      </section>
      <section className="mt-10">
        <h2 className="mb-3 text-lg font-bold">쓴 기록 {item.notes.length.toLocaleString("ko-KR")}개</h2>
        {item.notes.length === 0 ? (
          <p className="text-sm break-keep">아직 기록이 없습니다. 마음에 든 문장이나 감상을 남겨 보세요.</p>
        ) : (
          <ul className="divide-y divide-neutral-200 border-y border-neutral-200">
            {item.notes.map((note) => (
              <NoteItem key={note.id} bookId={item.bookId} note={note} />
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
