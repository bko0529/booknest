import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getAdminBook, requireAdmin } from "@/lib/api";
import { EditForm } from "./edit-form";

export const metadata: Metadata = { title: "도서 정보 수정 | 북네스트" };

type Params = PageProps<"/admin/books/[id]">["params"];

export default function EditBookPage({ params }: PageProps<"/admin/books/[id]">) {
  return (
    <main className="mx-auto max-w-lg px-6 py-12">
      <h1 className="mb-8 text-2xl font-bold">도서 정보 수정</h1>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <Book params={params} />
      </Suspense>
      <Link href="/admin/books" className="mt-8 inline-block text-sm underline">
        도서 목록으로
      </Link>
    </main>
  );
}

async function Book({ params }: { params: Params }) {
  await requireAdmin();
  const { id } = await params;
  const book = /^[1-9]\d{0,14}$/.test(id) ? await getAdminBook(Number(id)) : null;
  if (!book) return <p>도서를 찾을 수 없습니다.</p>;
  return (
    <>
      <dl className="mb-6 grid grid-cols-[5rem_1fr] gap-y-2 text-sm">
        <dt className="text-neutral-600">제목</dt>
        <dd className="font-medium">{book.title}</dd>
        <dt className="text-neutral-600">저자</dt>
        <dd>{book.author}</dd>
        <dt className="text-neutral-600">출판사</dt>
        <dd>{book.publisher}</dd>
        <dt className="text-neutral-600">ISBN</dt>
        <dd>{book.isbn}</dd>
        <dt className="text-neutral-600">정가</dt>
        <dd>{book.listPrice.toLocaleString("ko-KR")}원</dd>
      </dl>
      <EditForm book={book} />
    </>
  );
}
