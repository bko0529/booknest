import { withTransaction } from "../../db.ts";
import { koreanDate } from "../../format-date.ts";
import { AppError } from "../../middlewares/error.ts";
import { aiTerm } from "./ai-term.data.ts";
import {
  type AiFeature,
  countUsagesForUpdate,
  deleteUsage,
  hasAgreed,
  insertUsage,
  saveAgreement,
} from "./ai-usage.repository.ts";

export const DAILY_LIMIT = 20;

export const getAiTerm = async (userId: number) => ({ ...aiTerm, agreed: await hasAgreed(userId, aiTerm.version) });

export async function agreeToAi(userId: number, version: string): Promise<void> {
  if (version !== aiTerm.version) {
    throw new AppError(409, "TERM_CHANGED", "동의할 내용이 바뀌었습니다. 새로고침한 뒤 다시 확인해 주세요.");
  }
  await saveAgreement(userId, version);
}

// AI를 부르는 기능은 모두 이 함수를 거친다 (FR-ES-09). 동의와 하루 횟수를 확인한 뒤에만 call을 실행한다.
// 답을 받지 못하면 횟수를 되돌린다. 하루는 한국 시각 0시에 바뀐다.
export async function withAi<T>(userId: number, feature: AiFeature, call: () => Promise<T>): Promise<T> {
  if (!(await hasAgreed(userId, aiTerm.version))) {
    throw new AppError(403, "AI_CONSENT_REQUIRED", "AI 기능을 쓰려면 글과 사진 전송에 동의해 주세요.");
  }
  const usageId = await withTransaction(async (conn) => {
    const today = new Date(`${koreanDate(new Date())}T00:00:00+09:00`);
    if ((await countUsagesForUpdate(conn, userId, today)) >= DAILY_LIMIT) {
      throw new AppError(429, "AI_LIMIT_EXCEEDED", `AI 기능은 하루 ${DAILY_LIMIT}번까지 쓸 수 있습니다. 내일 다시 이용해 주세요.`);
    }
    return insertUsage(conn, userId, feature);
  });
  try {
    return await call();
  } catch (error) {
    await deleteUsage(usageId);
    throw error;
  }
}
