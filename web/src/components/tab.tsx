import type { Route } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

// 목록을 나누어 보는 탭. 주소가 바뀌므로 링크로 만든다.
export const Tabs = ({ label, children }: { label: string; children: ReactNode }) => (
  <nav aria-label={label} className="mb-6 flex gap-6 border-b border-neutral-200">
    {children}
  </nav>
);

export const Tab = ({ href, selected, children }: { href: Route; selected: boolean; children: ReactNode }) => (
  <Link
    href={href}
    aria-current={selected ? "page" : undefined}
    className={`-mb-px border-b-2 pb-2 ${selected ? "border-green-700 font-bold" : "border-transparent text-neutral-600"}`}
  >
    {children}
  </Link>
);
