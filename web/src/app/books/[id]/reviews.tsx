import { Pagination } from "@/components/pagination";
import { getMe, getMyReview, getReviews } from "@/lib/api";
import { formatDate } from "@/lib/format-date";
import { MyReview } from "./my-review";
import { RemoveReview } from "./remove-review";

type Props = { bookId: number; searchParams: PageProps<"/books/[id]">["searchParams"] };

export async function Reviews({ bookId, searchParams }: Props) {
  const params = await searchParams;
  const requested = typeof params.page === "string" ? params.page : "1";
  const [mine, me, { reviews, total, page, pageSize }] = await Promise.all([
    getMyReview(bookId),
    getMe(),
    getReviews(bookId, requested),
  ]);
  return (
    <>
      <MyReview bookId={bookId} mine={mine} />
      {reviews.length === 0 ? (
        <p className="mt-8">{total === 0 ? "아직 리뷰가 없습니다." : "이 페이지에는 리뷰가 없습니다."}</p>
      ) : (
        <ul className="mt-8 divide-y divide-neutral-200 border-y border-neutral-200">
          {reviews.map((review) => (
            <li key={review.id} className="py-4">
              <p className="text-green-700" role="img" aria-label={`5점 만점에 ${review.rating}점`}>
                {"★".repeat(review.rating)}
                {"☆".repeat(5 - review.rating)}
              </p>
              <p className="text-sm text-neutral-600">
                {review.nickname} · {formatDate(review.createdAt)}
              </p>
              <p className="mt-2 break-words whitespace-pre-line">{review.content}</p>
              {review.imageUrls.length > 0 && (
                <ul className="mt-3 grid max-w-sm grid-cols-3 gap-2">
                  {review.imageUrls.map((url, index) => (
                    <li key={url}>
                      <a href={url} target="_blank" rel="noreferrer">
                        {/* 삭제한 사진이 남지 않게 next/image로 저장하지 않고 그대로 보여준다. */}
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={url}
                          alt={`${review.nickname}님이 올린 사진 ${index + 1}`}
                          loading="lazy"
                          className="aspect-square w-full rounded border border-neutral-200 object-cover"
                        />
                      </a>
                    </li>
                  ))}
                </ul>
              )}
              {me?.role === "ADMIN" && <RemoveReview id={review.id} nickname={review.nickname} />}
            </li>
          ))}
        </ul>
      )}
      <Pagination
        page={page}
        pageSize={pageSize}
        total={total}
        href={(value) => `/books/${bookId}?page=${value}#reviews`}
      />
    </>
  );
}
