import { defineExternal } from "./external.ts";

// 알림 API (FR-ES-07). 지금은 모의 구현이며 실제 이메일은 나가지 않는다.
export type Message = { email: string; title: string; content: string };

// 이메일이 notify-error로 시작하면 API 연결 실패를 흉내 낸다.
export const sendEmail = defineExternal("알림", async (_signal, { email }: Message): Promise<void> => {
  if (email.startsWith("notify-error")) throw new Error("모의 연결 실패");
});
