import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { won } from "@/components/book-card";
import { BookCover } from "@/components/book-cover";
import { Pagination } from "@/components/pagination";
import { getMe, getQuestions, type Me, type Question, type QuestionPage } from "@/lib/api";
import { formatDate } from "@/lib/format-date";
import { grades } from "@/lib/labels";
import { loginPath } from "@/lib/login-path";
import { QuestionForm } from "./question-form";
import { RemoveQuestion } from "./remove-question";

type Props = PageProps<"/products/[id]/questions">;

async function load({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const [{ id }, { page }] = await Promise.all([params, searchParams]);
  return getQuestions(id, typeof page === "string" ? page : "1");
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const found = await load(props);
  return { title: `${found ? `${found.product.title} 상품 질문` : "상품 질문"} | 북네스트`, robots: { index: false } };
}

export default function QuestionsPage({ params, searchParams }: Props) {
  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <h1 className="mb-6 text-2xl font-bold">상품 질문</h1>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <Questions params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Questions(props: Pick<Props, "params" | "searchParams">) {
  const [found, me] = await Promise.all([load(props), getMe()]);
  if (!found) {
    return (
      <>
        <p>상품을 찾을 수 없습니다. 삭제된 상품일 수 있습니다.</p>
        <Link href="/books" className="mt-4 inline-block underline">
          도서 검색으로
        </Link>
      </>
    );
  }
  const { product, questions, total, page, pageSize } = found;
  return (
    <>
      <div className="flex gap-4 border-y border-neutral-200 py-4 text-sm">
        <div className="w-16 shrink-0">
          <BookCover url={product.coverUrl} />
        </div>
        <div className="min-w-0">
          <Link href={`/books/${product.bookId}`} className="font-medium break-words hover:underline">
            {product.title}
          </Link>
          <p className="break-words text-neutral-600">
            {product.sellerNickname}님의 중고 · 등급 {grades[product.grade]}
          </p>
          <p>
            <span className="font-bold">{won(product.price)}</span>{" "}
            <span className="text-neutral-600">
              {product.shippingFee > 0 ? `배송비 ${won(product.shippingFee)}` : "무료 배송"}
            </span>
          </p>
        </div>
      </div>
      <Ask product={product} me={me} />
      <h2 className="mt-10 mb-3 text-lg font-bold">질문 {total.toLocaleString("ko-KR")}개</h2>
      {questions.length === 0 ? (
        <p>{total === 0 ? "아직 질문이 없습니다." : "이 페이지에는 질문이 없습니다."}</p>
      ) : (
        <ul className="divide-y divide-neutral-200 border-y border-neutral-200">
          {questions.map((question) => (
            <QuestionRow key={question.id} question={question} me={me} isSeller={me?.id === product.sellerId} />
          ))}
        </ul>
      )}
      <Pagination
        page={page}
        pageSize={pageSize}
        total={total}
        href={(value) => `/products/${product.id}/questions?page=${value}`}
      />
    </>
  );
}

// 다른 회원의 판매 중 상품에만 질문할 수 있다. 서버도 다시 확인한다.
function Ask({ product, me }: { product: QuestionPage["product"]; me: Me | null }) {
  if (me?.id === product.sellerId || me?.role === "ADMIN") return null;
  if (product.status !== "ON_SALE") return <p className="mt-6">판매가 끝났거나 결제 중인 상품이라 질문할 수 없습니다.</p>;
  if (!me) {
    return (
      <p className="mt-6">
        <Link href={loginPath(`/products/${product.id}/questions`)} className="text-green-700 underline">
          로그인
        </Link>
        하면 질문할 수 있습니다.
      </p>
    );
  }
  return (
    <div className="mt-6">
      <QuestionForm target={{ productId: product.id }} />
    </div>
  );
}

function QuestionRow({ question, me, isSeller }: { question: Question; me: Me | null; isSeller: boolean }) {
  const { id, answer, answeredAt } = question;
  const isAdmin = me?.role === "ADMIN";
  return (
    <li className="py-4">
      <p className="text-sm text-neutral-600">
        {question.nickname} · {formatDate(question.createdAt)}
        {question.isMine && " · 내 질문"}
      </p>
      <p className="mt-1 break-words whitespace-pre-line">{question.question}</p>
      {answer !== null ? (
        <div className="mt-3 rounded-md bg-green-50 p-3">
          <p className="text-sm text-neutral-600">판매자 답변{answeredAt && ` · ${formatDate(answeredAt)}`}</p>
          <p className="mt-1 break-words whitespace-pre-line">{answer}</p>
        </div>
      ) : (
        <p className="mt-2 text-sm text-neutral-600">답변을 기다리고 있습니다.</p>
      )}
      {isSeller && answer === null && (
        <div className="mt-3">
          <QuestionForm target={{ questionId: id }} />
        </div>
      )}
      {(isAdmin || (question.isMine && answer === null)) && <RemoveQuestion id={id} byAdmin={isAdmin} />}
    </li>
  );
}
