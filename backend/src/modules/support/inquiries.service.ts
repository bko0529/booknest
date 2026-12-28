import type { PoolConnection } from "mysql2/promise";
import { withTransaction } from "../../db.ts";
import { AppError } from "../../middlewares/error.ts";
import { MAX_IMAGES, tooManyImages } from "../../middlewares/images.ts";
import { removeImages, saveImages } from "../../uploads.ts";
import { notify } from "../notifications/notifications.service.ts";
import {
  canSeeInquiryImage,
  deleteInquiry,
  findBuybackTargets,
  findInquiries,
  findInquiry,
  findMyInquiries,
  findOrderTarget,
  findOrderTargets,
  insertInquiry,
  type InquiryFilter,
  type InquiryInput,
  type InquiryState,
  isMyBuyback,
  lockInquiry,
  saveAnswer,
  updateInquiry,
} from "./inquiries.repository.ts";

const PAGE_SIZE = 20;
// 첨부할 내역은 최근 것부터 이만큼 보여준다.
const MAX_TARGETS = 50;
export const INQUIRY_IMAGES = "inquiries";
const IMAGE_PATH = "/api/inquiry-images/";
const toUrl = (name: string) => IMAGE_PATH + name;
const toName = (url: string) => url.slice(IMAGE_PATH.length);

const notFound = () => new AppError(404, "INQUIRY_NOT_FOUND", "문의를 찾을 수 없습니다.");
const answered = () => new AppError(409, "ALREADY_ANSWERED", "답변이 등록된 문의는 바꿀 수 없습니다.");

// ---------- 문의 등록 (FR-CS-02) ----------

export async function getTargets(userId: number) {
  const [orderItems, buybacks] = await Promise.all([
    findOrderTargets(userId, MAX_TARGETS),
    findBuybackTargets(userId, MAX_TARGETS),
  ]);
  return { orderItems, buybacks };
}

// 유형에 맞는 내 내역만 첨부할 수 있다. 주문·배송과 취소·반품은 내가 산 상품, 회원 간 거래는 내가 사거나 판 회원 중고다.
async function checkTarget(userId: number, { category, orderItemId, buybackRequestId }: InquiryInput): Promise<void> {
  if (orderItemId === null && buybackRequestId === null) return;
  const wrong = new AppError(400, "INVALID_TARGET", "문의 유형에 맞는 내역을 선택해 주세요.");
  if (orderItemId !== null && buybackRequestId !== null) throw wrong;
  if (buybackRequestId !== null) {
    if (category !== "BUYBACK" || !(await isMyBuyback(userId, buybackRequestId))) throw wrong;
    return;
  }
  const item = await findOrderTarget(userId, orderItemId!);
  const allowed = category === "MEMBER_TRADE" ? item?.memberTrade : (category === "ORDER" || category === "RETURN") && item?.bought;
  if (!allowed) throw wrong;
}

export async function addInquiry(userId: number, input: InquiryInput, images: Buffer[]): Promise<{ id: number }> {
  await checkTarget(userId, input);
  const names = await saveImages(INQUIRY_IMAGES, images);
  try {
    return { id: await insertInquiry(userId, { ...input, imageUrls: names.map(toUrl) }) };
  } catch (error) {
    await removeImages(INQUIRY_IMAGES, names);
    throw error;
  }
}

// ---------- 내 문의 (FR-CS-03) ----------

export async function listMyInquiries(userId: number, page: number) {
  return { ...(await findMyInquiries(userId, page, PAGE_SIZE)), page, pageSize: PAGE_SIZE };
}

export async function getMyInquiry(userId: number, id: number) {
  const found = await findInquiry(id);
  if (found?.userId !== userId) throw notFound();
  const { userId: _userId, nickname: _nickname, ...inquiry } = found;
  return inquiry;
}

// 답변 대기인 내 문의만 바꾼다. 쓰지 않게 된 사진은 저장이 끝난 뒤에 지운다.
async function changeInquiry(
  userId: number,
  id: number,
  change: (conn: PoolConnection, inquiry: InquiryState) => Promise<string[]>,
): Promise<void> {
  const unused = await withTransaction(async (conn) => {
    const inquiry = await lockInquiry(conn, id);
    if (inquiry?.userId !== userId) throw notFound();
    if (inquiry.status !== "WAITING") throw answered();
    return change(conn, inquiry);
  });
  await removeImages(INQUIRY_IMAGES, unused.map(toName));
}

// 남길 사진과 새 사진을 합쳐 3장까지 둔다.
export async function editInquiry(
  userId: number,
  id: number,
  { keepImageUrls, ...input }: InquiryInput & { keepImageUrls: string[] },
  images: Buffer[],
): Promise<void> {
  if (keepImageUrls.length + images.length > MAX_IMAGES) throw tooManyImages(MAX_IMAGES);
  await checkTarget(userId, input);
  const names = await saveImages(INQUIRY_IMAGES, images);
  try {
    await changeInquiry(userId, id, async (conn, { imageUrls }) => {
      if (keepImageUrls.some((url) => !imageUrls.includes(url))) {
        throw new AppError(409, "IMAGE_CHANGED", "문의의 사진이 바뀌었습니다. 새로고침한 뒤 다시 수정해 주세요.");
      }
      await updateInquiry(conn, id, { ...input, imageUrls: [...keepImageUrls, ...names.map(toUrl)] });
      return imageUrls.filter((url) => !keepImageUrls.includes(url));
    });
  } catch (error) {
    await removeImages(INQUIRY_IMAGES, names);
    throw error;
  }
}

export const removeInquiry = (userId: number, id: number) =>
  changeInquiry(userId, id, async (conn, { imageUrls }) => {
    await deleteInquiry(conn, id);
    return imageUrls;
  });

export async function checkInquiryImage(name: string, user: { id: number; role: string }): Promise<void> {
  if (await canSeeInquiryImage(toUrl(name), user.role === "ADMIN" ? null : user.id)) return;
  throw new AppError(404, "IMAGE_NOT_FOUND", "사진을 찾을 수 없습니다.");
}

// ---------- 관리자 (FR-CS-04, FR-CS-05) ----------

export async function listInquiries(filter: InquiryFilter, page: number) {
  return { ...(await findInquiries(filter, page, PAGE_SIZE)), page, pageSize: PAGE_SIZE };
}

export async function getInquiry(id: number) {
  const found = await findInquiry(id);
  if (!found) throw notFound();
  const { userId: _userId, ...inquiry } = found;
  return inquiry;
}

export async function answerInquiry(adminId: number, id: number, answer: string): Promise<void> {
  const inquiry = await findInquiry(id);
  if (!inquiry) throw notFound();
  if (!(await saveAnswer(id, adminId, answer))) {
    throw new AppError(409, "INQUIRY_CHANGED", "이미 답변했거나 회원이 삭제한 문의입니다. 새로고침한 뒤 확인해 주세요.");
  }
  await notify([inquiry.userId], {
    type: "INQUIRY",
    title: "문의 답변 등록",
    content: `「${inquiry.title}」 문의에 답변이 등록되었습니다.`,
    linkPath: `/support/inquiries/${id}`,
  });
}
