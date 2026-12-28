import { rejectContact } from "../../contact-check.ts";
import { withTransaction } from "../../db.ts";
import { AppError } from "../../middlewares/error.ts";
import { notify, shorten } from "../notifications/notifications.service.ts";
import { lockProduct } from "../product-reports/product-reports.repository.ts";
import {
  deleteAnyQuestion,
  deleteWaitingQuestion,
  findAskedProduct,
  findQuestions,
  insertQuestion,
  lockQuestion,
  saveAnswer,
} from "./product-questions.repository.ts";

const PAGE_SIZE = 20;
const productNotFound = () => new AppError(404, "PRODUCT_NOT_FOUND", "회원 중고 상품을 찾을 수 없습니다.");
const questionNotFound = () => new AppError(404, "QUESTION_NOT_FOUND", "질문을 찾을 수 없습니다.");
const alreadyAnswered = (message: string) => new AppError(409, "ALREADY_ANSWERED", message);
const linkPath = (productId: number) => `/products/${productId}/questions`;

// 첫 글자만 보여주고, 별 개수를 고정해 글자 수도 알 수 없게 한다.
export const maskNickname = (nickname: string): string => `${[...nickname][0] ?? ""}***`;

// 비회원도 볼 수 있다. 질문한 회원의 번호와 닉네임은 그대로 내보내지 않는다 (FR-MK-18).
export async function listQuestions(productId: number, viewerId: number | undefined, page: number) {
  const [product, { questions, total }] = await Promise.all([
    findAskedProduct(productId),
    findQuestions(productId, page, PAGE_SIZE),
  ]);
  if (!product) throw productNotFound();
  return {
    product,
    questions: questions.map(({ userId, nickname, ...question }) => ({
      ...question,
      nickname: nickname === null ? "탈퇴한 회원" : maskNickname(nickname),
      isMine: userId === viewerId,
    })),
    total,
    page,
    pageSize: PAGE_SIZE,
  };
}

export async function ask(userId: number, productId: number, question: string): Promise<{ id: number }> {
  rejectContact(question, "질문에");
  const { id, sellerId, title } = await withTransaction(async (conn) => {
    const product = await lockProduct(conn, productId);
    if (!product || product.status === "HIDDEN" || product.status === "DELETED") throw productNotFound();
    if (product.sellerId === userId) {
      throw new AppError(409, "OWN_PRODUCT", "내가 판매하는 상품에는 질문할 수 없습니다.");
    }
    if (product.status !== "ON_SALE") {
      throw new AppError(409, "NOT_ON_SALE", "판매 중인 상품에만 질문할 수 있습니다.");
    }
    return { ...product, id: await insertQuestion(conn, productId, userId, question) };
  });
  await notify([sellerId], {
    type: "TRADE",
    title: "상품 질문 등록",
    content: `「${shorten(title)}」 상품에 질문이 올라왔습니다. 답변을 남겨 주세요.`,
    linkPath: linkPath(productId),
  });
  return { id };
}

// 답변은 질문마다 한 번만 남길 수 있다.
export async function answer(sellerId: number, id: number, text: string): Promise<void> {
  rejectContact(text, "답변에");
  const question = await withTransaction(async (conn) => {
    const found = await lockQuestion(conn, id);
    if (!found) throw questionNotFound();
    if (found.sellerId !== sellerId) {
      throw new AppError(403, "SELLER_ONLY", "상품을 판매하는 회원만 답변할 수 있습니다.");
    }
    if (!(await saveAnswer(conn, id, text))) throw alreadyAnswered("이미 답변한 질문입니다.");
    return found;
  });
  await notify([question.userId], {
    type: "TRADE",
    title: "상품 답변 등록",
    content: `「${shorten(question.title)}」 상품에 남긴 질문에 답변이 올라왔습니다.`,
    linkPath: linkPath(question.productId),
  });
}

export async function removeMine(userId: number, id: number): Promise<void> {
  await withTransaction(async (conn) => {
    const question = await lockQuestion(conn, id);
    if (!question || question.userId !== userId) throw questionNotFound();
    if (!(await deleteWaitingQuestion(conn, id))) throw alreadyAnswered("답변이 등록된 질문은 삭제할 수 없습니다.");
  });
}

// 관리자가 부적절한 질문을 답변과 함께 삭제한다.
export async function removeAny(id: number): Promise<void> {
  if (!(await deleteAnyQuestion(id))) throw questionNotFound();
}
