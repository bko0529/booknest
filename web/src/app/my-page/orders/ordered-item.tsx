import Link from "next/link";
import type { ReactNode } from "react";
import { won } from "@/components/book-card";
import { BookCover } from "@/components/book-cover";
import type { OrderedItem } from "@/lib/api";
import { grades, orderStatuses, productTypes } from "@/lib/labels";

// 주문한 상품 한 줄. 가격은 주문할 때의 가격이다. children에는 상품 아래에 보여줄 내용을 넣는다.
export function OrderedItemRow({ item, children }: { item: OrderedItem; children?: ReactNode }) {
  return (
    <li className="flex gap-3 py-3 text-sm">
      <div className="w-16 shrink-0">
        <BookCover url={item.coverUrl} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="font-bold text-green-700">{orderStatuses[item.status]}</p>
        <Link href={`/books/${item.bookId}`} className="font-medium break-words hover:underline">
          {item.title}
        </Link>
        <p className="break-keep text-neutral-600">
          {productTypes[item.type]}
          {item.grade && ` · 등급 ${grades[item.grade]}`} · {item.quantity}개
        </p>
        {children}
      </div>
      <p className="shrink-0 font-bold">{won(item.price * item.quantity)}</p>
    </li>
  );
}
