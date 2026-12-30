import { describeCondition, judgeGrade, type Photo } from "../../external/ai.ts";
import { AppError } from "../../middlewares/error.ts";
import { checkImageType } from "../../uploads.ts";
import { GRADES } from "../books/search-books.repository.ts";
import { withAi } from "./ai-usage.service.ts";

// 상품 사진과 같은 수 (FR-MK-01, FR-MK-21)
export const MAX_AI_PHOTOS = 5;
const MAX_DESCRIPTION = 500;
const JUDGED_GRADES = [...GRADES, "REJECT"] as const;
type JudgedGrade = (typeof JUDGED_GRADES)[number];

function toPhotos(images: Buffer[]): Photo[] {
  if (images.length === 0) throw new AppError(400, "IMAGE_REQUIRED", "책 사진을 1장 이상 올려 주세요.");
  return images.map((data) => ({ type: checkImageType(data), data }));
}

// 상태 설명의 초안. 저장하지 않고 돌려주기만 한다 (FR-MK-20). 사진으로 상태를 알 수 없으면 null
export async function draftDescription(userId: number, images: Buffer[]): Promise<{ description: string | null }> {
  const photos = toPhotos(images);
  const text = await withAi(userId, "LISTING", () => describeCondition(photos));
  return { description: text?.trim().slice(0, MAX_DESCRIPTION) || null };
}

// 등급 제안 (FR-MK-21). 판단하지 못했거나 정해진 등급이 아니면 제안하지 않는다.
export async function suggestGrade(
  userId: number,
  images: Buffer[],
): Promise<{ suggestion: { grade: JudgedGrade; reason: string } | null }> {
  const photos = toPhotos(images);
  const judged = await withAi(userId, "GRADE", () => judgeGrade(photos));
  const grade = JUDGED_GRADES.find((known) => known === judged?.grade);
  return { suggestion: judged && grade ? { grade, reason: judged.reason } : null };
}
