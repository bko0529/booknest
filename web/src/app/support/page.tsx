import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getFaqs, type SupportCategory } from "@/lib/api";
import { supportCategories } from "@/lib/labels";

export const metadata: Metadata = { title: "고객센터 | 북네스트" };

type Props = PageProps<"/support">;
const categories = Object.keys(supportCategories) as SupportCategory[];

export default function SupportPage({ searchParams }: Props) {
  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <h1 className="mb-4 text-2xl font-bold">고객센터</h1>
      <p className="mb-10 flex flex-wrap gap-x-4 gap-y-2 font-medium text-green-700">
        <Link href="/support/inquiries/new" className="underline">
          문의하기
        </Link>
        <Link href="/support/inquiries" className="underline">
          내 문의 내역
        </Link>
      </p>
      <h2 className="mb-4 text-lg font-bold">자주 묻는 질문</h2>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <Faqs searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Faqs({ searchParams }: { searchParams: Props["searchParams"] }) {
  const [params, faqs] = await Promise.all([searchParams, getFaqs()]);
  const selected = categories.find((category) => category === params.category);
  const shown = faqs.filter((faq) => !selected || faq.category === selected);
  const link = "text-neutral-600 hover:underline aria-[current=page]:font-bold aria-[current=page]:text-green-700";
  return (
    <>
      <nav aria-label="질문 유형" className="mb-4 flex flex-wrap gap-x-4 gap-y-2 text-sm">
        <Link href="/support" aria-current={selected ? undefined : "page"} className={link}>
          전체
        </Link>
        {categories.map((category) => (
          <Link
            key={category}
            href={`/support?category=${category}`}
            aria-current={category === selected ? "page" : undefined}
            className={link}
          >
            {supportCategories[category]}
          </Link>
        ))}
      </nav>
      {shown.length === 0 ? (
        <p className="py-8 text-neutral-600">아직 등록된 질문이 없습니다.</p>
      ) : (
        <ul className="divide-y divide-neutral-200 border-y border-neutral-200">
          {shown.map((faq) => (
            <li key={faq.id}>
              <details>
                <summary className="cursor-pointer py-4 break-words">
                  <span className="text-sm text-neutral-600">[{supportCategories[faq.category]}]</span>{" "}
                  <span className="font-medium">{faq.question}</span>
                </summary>
                <p className="pb-5 pl-4 break-words whitespace-pre-line">{faq.answer}</p>
              </details>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
