import { defineExternal } from "./external.ts";

// AI API (FR-ES-09). 지금은 모의 구현이며 사진을 밖으로 보내지 않는다.
// 보낼 수 있는 값은 사진뿐이다. 회원의 이름, 연락처, 주소, 계좌는 받지 않는다.
export type Photo = { type: "jpg" | "png" | "webp"; data: Buffer };

// 사진을 여러 장 살펴보므로 다른 API보다 오래 기다린다. 웹 서버가 30초에 끊으므로 그보다 짧게 둔다.
const AI_TIMEOUT_MS = 25_000;

const samples = [
  { grade: "BEST", state: "표지와 모서리가 깨끗하고 접힌 곳이 보이지 않습니다.", reason: "사용한 흔적이 거의 보이지 않습니다." },
  { grade: "GOOD", state: "모서리에 약간 닳은 흔적이 있고, 필기나 얼룩은 보이지 않습니다.", reason: "모서리가 조금 닳았지만 필기는 보이지 않습니다." },
  { grade: "FAIR", state: "책 옆면이 조금 변색되었고 일부 쪽에 밑줄이 있습니다.", reason: "옆면의 변색과 밑줄이 보입니다." },
  { grade: "REJECT", state: "물에 젖은 흔적이 있고 일부 쪽이 울었습니다.", reason: "물에 젖어 쪽이 울어 있습니다." },
];

// 같은 사진에는 같은 답을 하도록 첫 사진의 크기로 고른다. 다섯 번에 한 번은 판단하지 못한다.
// 사진 안에 AI-FAIL이라는 글자가 있으면 API 연결 실패를 흉내 낸다.
function look(photos: Photo[]) {
  if (photos.some(({ data }) => data.includes("AI-FAIL"))) throw new Error("모의 연결 실패");
  return samples[photos[0]!.data.length % (samples.length + 1)] ?? null;
}

// 사진에서 확인되는 책의 상태를 설명하는 글. 책의 상태를 알 수 없으면 null
export const describeCondition = defineExternal(
  "AI",
  async (_signal, photos: Photo[]): Promise<string | null> => {
    const seen = look(photos);
    return seen && `${seen.state} 자세한 상태는 사진을 확인해 주세요.`;
  },
  AI_TIMEOUT_MS,
);

// 등급과 판단한 이유. 사진으로 판단하기 어려우면 null. AI가 정해지지 않은 등급을 답할 수 있어 받는 쪽에서 다시 확인한다.
export const judgeGrade = defineExternal(
  "AI",
  async (_signal, photos: Photo[]): Promise<{ grade: string; reason: string } | null> => {
    const seen = look(photos);
    return seen && { grade: seen.grade, reason: seen.reason };
  },
  AI_TIMEOUT_MS,
);
