import type { PoolConnection } from "mysql2/promise";
import { withTransaction } from "../../db.ts";
import { MAX_IMAGES } from "../../middlewares/images.ts";
import { AppError } from "../../middlewares/error.ts";
import { removeImages, saveImages } from "../../uploads.ts";
import { lockUser } from "../users/users.repository.ts";
import { bookExists } from "../wishlists/wishlists.repository.ts";
import {
  deleteReview,
  findConfirmedItem,
  findMyReview,
  findReviewBookId,
  findReviews,
  findReviewState,
  insertReview,
  lockBook,
  markReviewRemoved,
  refreshBookRating,
  type ReviewState,
  updateReview,
} from "./reviews.repository.ts";

const PAGE_SIZE = 10;
export const REVIEW_IMAGES = "reviews";
const IMAGE_PATH = "/api/review-images/";
const toUrl = (name: string) => IMAGE_PATH + name;
const toName = (url: string) => url.slice(IMAGE_PATH.length);

const bookNotFound = () => new AppError(404, "BOOK_NOT_FOUND", "도서를 찾을 수 없습니다.");
const reviewNotFound = () => new AppError(404, "REVIEW_NOT_FOUND", "리뷰를 찾을 수 없습니다.");

export type ReviewText = { rating: number; content: string };

export async function getReviews(bookId: number, page: number) {
  if (!(await bookExists(bookId))) throw bookNotFound();
  return { ...(await findReviews(bookId, page, PAGE_SIZE)), page, pageSize: PAGE_SIZE };
}

// 내가 이 도서에 리뷰를 쓸 수 있는지, 이미 썼는지 알려준다.
export async function getMyReview(userId: number, bookId: number) {
  const found = await findMyReview(userId, bookId);
  if (found?.removed) return { status: "REMOVED", review: null };
  if (found) {
    const { removed: _removed, ...review } = found;
    return { status: "WRITTEN", review };
  }
  return { status: (await findConfirmedItem(userId, bookId)) ? "WRITABLE" : "NOT_CONFIRMED", review: null };
}

// 리뷰를 쓸 수 없으면 이유를 알려준다 (FR-PO-07). 쓸 수 있으면 구매확정한 주문 상품 번호를 돌려준다.
async function checkWritable(userId: number, bookId: number, conn?: PoolConnection): Promise<number> {
  const written = await findMyReview(userId, bookId, conn);
  if (written?.removed) {
    throw new AppError(409, "REVIEW_REMOVED", "관리자가 리뷰를 삭제한 도서에는 다시 등록할 수 없습니다.");
  }
  if (written) throw new AppError(409, "ALREADY_REVIEWED", "리뷰는 도서마다 한 번만 등록할 수 있습니다.");
  const itemId = await findConfirmedItem(userId, bookId, conn);
  if (!itemId) throw new AppError(409, "NOT_CONFIRMED", "구매확정한 도서에만 리뷰를 등록할 수 있습니다.");
  return itemId;
}

export async function addReview(
  userId: number,
  bookId: number,
  text: ReviewText,
  images: Buffer[],
): Promise<{ id: number }> {
  if (!(await bookExists(bookId))) throw bookNotFound();
  // 쓸 수 없는 도서이면 사진을 저장하지 않는다.
  await checkWritable(userId, bookId);
  const names = await saveImages(REVIEW_IMAGES, images);
  try {
    return await withTransaction(async (conn) => {
      await lockUser(conn, userId);
      if (!(await lockBook(conn, bookId))) throw bookNotFound();
      const orderItemId = await checkWritable(userId, bookId, conn);
      const id = await insertReview(conn, { userId, bookId, orderItemId, ...text, imageUrls: names.map(toUrl) });
      await refreshBookRating(conn, bookId);
      return { id };
    });
  } catch (error) {
    await removeImages(REVIEW_IMAGES, names);
    throw error;
  }
}

// 리뷰를 바꾸고 도서의 평점을 다시 계산한다. 쓰지 않게 된 사진은 저장이 끝난 뒤에 지운다.
// 관리자가 삭제한 리뷰와 내가 쓰지 않은 리뷰는 없는 것으로 본다. userId가 null이면 관리자이다.
async function changeReview(
  id: number,
  userId: number | null,
  change: (conn: PoolConnection, review: ReviewState) => Promise<string[]>,
): Promise<void> {
  const bookId = await findReviewBookId(id);
  if (!bookId) throw reviewNotFound();
  const unused = await withTransaction(async (conn) => {
    if (userId !== null) await lockUser(conn, userId);
    await lockBook(conn, bookId);
    const review = await findReviewState(conn, id);
    if (!review || review.removed || (userId !== null && review.userId !== userId)) throw reviewNotFound();
    const urls = await change(conn, review);
    await refreshBookRating(conn, bookId);
    return urls;
  });
  await removeImages(REVIEW_IMAGES, unused.map(toName));
}

// 남길 사진과 새 사진을 합쳐 3장까지 둔다.
export async function editReview(
  userId: number,
  id: number,
  { keepImageUrls, ...text }: ReviewText & { keepImageUrls: string[] },
  images: Buffer[],
): Promise<void> {
  if (keepImageUrls.length + images.length > MAX_IMAGES) {
    throw new AppError(400, "INVALID_IMAGE", `사진은 ${MAX_IMAGES}장까지 올릴 수 있습니다.`);
  }
  const names = await saveImages(REVIEW_IMAGES, images);
  try {
    await changeReview(id, userId, async (conn, review) => {
      if (keepImageUrls.some((url) => !review.imageUrls.includes(url))) {
        throw new AppError(409, "IMAGE_CHANGED", "리뷰의 사진이 바뀌었습니다. 새로고침한 뒤 다시 수정해 주세요.");
      }
      await updateReview(conn, id, { ...text, imageUrls: [...keepImageUrls, ...names.map(toUrl)] });
      return review.imageUrls.filter((url) => !keepImageUrls.includes(url));
    });
  } catch (error) {
    await removeImages(REVIEW_IMAGES, names);
    throw error;
  }
}

// 본인이 삭제하면 다시 등록할 수 있다.
export const deleteMyReview = (userId: number, id: number) =>
  changeReview(id, userId, async (conn, review) => {
    await deleteReview(conn, id);
    return review.imageUrls;
  });

// 관리자가 삭제하면 다시 등록할 수 없다 (FR-MF-10).
export const removeReview = (id: number) =>
  changeReview(id, null, async (conn, review) => {
    await markReviewRemoved(conn, id);
    return review.imageUrls;
  });
