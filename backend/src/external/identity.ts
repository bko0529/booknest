import { defineExternal } from "./external.ts";

// 본인인증 API (FR-ES-01). 지금은 모의 구현이며 실제로 본인을 확인하지 않는다.
export type Person = { name: string; birthDate: string; phone: string };
export type IdentityResult = { success: true; person: Person } | { success: false };

// 전화번호가 0000으로 끝나면 인증 실패를, 9999로 끝나면 API 연결 실패를 흉내 낸다.
// 그 밖에는 입력한 그대로 성공한다.
export const verifyIdentity = defineExternal(
  "본인인증",
  async (_signal, person: Person): Promise<IdentityResult> => {
    if (person.phone.endsWith("9999")) throw new Error("모의 연결 실패");
    if (person.phone.endsWith("0000")) return { success: false };
    return { success: true, person };
  },
);
