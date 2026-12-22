import Link from "next/link";
import type { ComponentProps } from "react";

type Props = {
  page: number;
  pageSize: number;
  total: number;
  href: (page: number) => ComponentProps<typeof Link>["href"];
};

// 한 페이지에 다 보이면 아무것도 보여주지 않는다.
export function Pagination({ page, pageSize, total, href }: Props) {
  const lastPage = Math.max(1, Math.ceil(total / pageSize));
  if (lastPage === 1 && page === 1) return null;
  return (
    <nav aria-label="페이지" className="mt-10 flex items-center justify-center gap-6 text-sm">
      {page > 1 && (
        <Link href={href(Math.min(page - 1, lastPage))} className="underline">
          이전
        </Link>
      )}
      <span>
        {page} / {lastPage}
      </span>
      {page < lastPage && (
        <Link href={href(page + 1)} className="underline">
          다음
        </Link>
      )}
    </nav>
  );
}
