"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ErrorText } from "@/components/field";
import type { AdminBookList } from "@/lib/api";
import { type ApiResult, deleteJson, patchJson } from "@/lib/post";
import { statusLabels } from "./rules";

const won = (value: number) => `${value.toLocaleString("ko-KR")}원`;
const buttonClass = "rounded-md border border-neutral-300 px-3 py-1.5 text-sm font-medium hover:bg-neutral-50 disabled:opacity-50";

export function BookTable({ books, total }: { books: AdminBookList["books"]; total: number }) {
  const router = useRouter();
  const [selected, setSelected] = useState<number[]>([]);
  const [message, setMessage] = useState<string>();
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  // 삭제해서 목록에서 사라진 도서는 선택에서도 뺀다.
  const bookIds = books.map((book) => book.id).filter((id) => selected.includes(id));
  const allSelected = bookIds.length === books.length;

  function toggle(id: number) {
    setSelected((prev) => (prev.includes(id) ? prev.filter((value) => value !== id) : [...prev, id]));
  }

  async function run<T>(request: Promise<ApiResult<T>>, describe: (data: T) => string) {
    setPending(true);
    setMessage(undefined);
    setError(undefined);
    const result = await request;
    setPending(false);
    if (!result.ok) return setError(result.error.message);
    setMessage(describe(result.data));
    setSelected([]);
    router.refresh();
  }

  const changeStatus = (status: "STOPPED" | "ON_SALE") =>
    run(patchJson<{ changed: number }>("/api/admin/books/status", { bookIds, status }), ({ changed }) =>
      status === "STOPPED" ? `${changed}권을 판매 중지했습니다.` : `${changed}권의 판매 중지를 해제했습니다.`,
    );

  function remove() {
    if (!confirm(`선택한 ${bookIds.length}권을 판매 목록에서 삭제할까요?`)) return;
    run(deleteJson<{ deleted: number }>("/api/admin/books", { bookIds }), ({ deleted }) => `${deleted}권을 삭제했습니다.`);
  }

  const disabled = pending || bookIds.length === 0;
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <p className="mr-auto text-sm text-neutral-600">
          전체 {total.toLocaleString("ko-KR")}권 중 {bookIds.length}권 선택
        </p>
        <button type="button" disabled={disabled} onClick={() => changeStatus("STOPPED")} className={buttonClass}>
          판매 중지
        </button>
        <button type="button" disabled={disabled} onClick={() => changeStatus("ON_SALE")} className={buttonClass}>
          중지 해제
        </button>
        <button type="button" disabled={disabled} onClick={remove} className={`${buttonClass} text-red-700`}>
          삭제
        </button>
      </div>
      <p role="status" className="text-sm text-green-700">
        {message}
      </p>
      <ErrorText>{error}</ErrorText>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-y border-neutral-300 whitespace-nowrap">
            <tr>
              <th className="py-2 pr-3">
                <input
                  type="checkbox"
                  aria-label="이 페이지의 도서 모두 선택"
                  checked={allSelected}
                  onChange={() => setSelected(allSelected ? [] : books.map((book) => book.id))}
                  className="size-4 accent-green-700"
                />
              </th>
              <th className="py-2 pr-3">도서</th>
              <th className="py-2 pr-3 text-right">판매가</th>
              <th className="py-2 pr-3 text-right">재고</th>
              <th className="py-2">상태</th>
            </tr>
          </thead>
          <tbody>
            {books.map((book) => (
              <tr key={book.id} className="border-b border-neutral-200">
                <td className="py-3 pr-3">
                  <input
                    type="checkbox"
                    aria-label={`${book.title} 선택`}
                    checked={bookIds.includes(book.id)}
                    onChange={() => toggle(book.id)}
                    className="size-4 accent-green-700"
                  />
                </td>
                <td className="py-3 pr-3">
                  <Link href={`/admin/books/${book.id}`} className="font-medium underline">
                    {book.title}
                  </Link>
                  <p className="text-neutral-600">
                    {book.author} · {book.publisher} · {book.isbn}
                  </p>
                </td>
                <td className="py-3 pr-3 text-right whitespace-nowrap">{won(book.price)}</td>
                <td className="py-3 pr-3 text-right whitespace-nowrap">
                  {book.stock.toLocaleString("ko-KR")}권
                  {book.lowStock && <p className="font-medium text-red-700">재고 부족</p>}
                </td>
                <td className="py-3 whitespace-nowrap">{statusLabels[book.status]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
