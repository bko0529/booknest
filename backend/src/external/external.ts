import { AppError } from "../middlewares/error.ts";

const TIMEOUT_MS = 5000;

// 외부 API 함수의 공통 틀 (FR-ES-08). 모의 구현과 실제 구현을 모두 이 틀로 감싼다.
//
//   export const 함수 = defineExternal("API 이름", async (signal, 값) => 결과);
//
// - "인증 실패", "결제 거절"처럼 API가 답한 결과는 return으로 돌려준다.
// - 연결 실패처럼 답을 받지 못한 경우는 throw한다. 5초 안에 답이 없어도 같은 503 오류가 된다.
// - 실제 구현은 fetch에 signal을 넘겨, 시간이 지나면 요청을 끊는다.
export function defineExternal<Args extends unknown[], Result>(
  name: string,
  call: (signal: AbortSignal, ...args: Args) => Promise<Result>,
  timeoutMs = TIMEOUT_MS,
): (...args: Args) => Promise<Result> {
  return async (...args) => {
    const controller = new AbortController();
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        const error = new Error(`${timeoutMs}ms 안에 답이 없습니다.`);
        reject(error);
        controller.abort(error);
      }, timeoutMs);
    });
    try {
      return await Promise.race([call(controller.signal, ...args), timeout]);
    } catch (error) {
      // 보낸 값에는 개인정보가 있을 수 있어 기록하지 않는다.
      console.error(`[외부 API] ${name} 호출 실패:`, error);
      throw new AppError(
        503,
        "EXTERNAL_API_FAILED",
        `${name} 서비스에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.`,
      );
    } finally {
      clearTimeout(timer);
    }
  };
}
