import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getShelfItem } from "@/lib/api";
import { canMakeCard } from "../can-make-card";
import { SentenceCard } from "./sentence-card";

export const metadata: Metadata = { title: "문장 카드 | 북네스트" };

type Props = PageProps<"/my-page/bookshelf/[bookId]/card/[noteId]">;

export default function SentenceCardPage({ params }: Pick<Props, "params">) {
  return (
    <main className="mx-auto max-w-lg px-6 py-12">
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <Content params={params} />
      </Suspense>
    </main>
  );
}

async function Content({ params }: Pick<Props, "params">) {
  const { bookId, noteId } = await params;
  const item = await getShelfItem(bookId, `/my-page/bookshelf/${bookId}/card/${noteId}`);
  const sentence = item?.notes.find((note) => String(note.id) === noteId)?.sentence ?? null;
  if (!item || !canMakeCard(sentence)) notFound();
  return (
    <>
      <p className="mb-4 text-sm">
        <Link href={`/my-page/bookshelf/${item.bookId}`} className="underline">
          독서 기록
        </Link>
      </p>
      <h1 className="mb-6 text-2xl font-bold">문장 카드</h1>
      <SentenceCard sentence={sentence} title={item.title} author={item.author} />
    </>
  );
}
