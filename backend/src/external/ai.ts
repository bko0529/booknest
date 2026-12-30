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

export type SeenBook = { title: string; author: string | null };

// 책장 사진의 책등에서 읽은 제목과 저자. 책을 찾지 못하면 빈 배열
export const readShelf = defineExternal(
  "AI",
  async (_signal, photo: Photo): Promise<SeenBook[]> => {
    if (photo.data.includes("AI-FAIL")) throw new Error("모의 연결 실패");
    if (photo.data.length % 5 === 4) return [];
    return [
      { title: "달빛 서점의 고양이", author: "한서윤" },
      { title: "골목길 경제학", author: "오지훈" },
      { title: "느리게 걷는 연습", author: null },
      { title: "아무도 모르는 책", author: "이름모를" },
    ];
  },
  AI_TIMEOUT_MS,
);

export type BookChoice = { id: number; title: string; author: string; category: string | null; description: string | null };

// 판매 중인 도서 목록에서 회원의 글에 맞는 책을 고른다. 목록에 없는 번호를 답할 수 있어 받는 쪽에서 다시 확인한다.
// 모의 구현은 제목, 분류, 소개에 회원이 쓴 낱말이 든 책을 고른다. 글에 AI-FAIL이 있으면 API 연결 실패를 흉내 낸다.
export const recommendBooks = defineExternal(
  "AI",
  async (_signal, wish: string, choices: BookChoice[], limit: number): Promise<{ id: number; reason: string }[]> => {
    if (wish.includes("AI-FAIL")) throw new Error("모의 연결 실패");
    const words = wish.split(/[\s,.!?]+/).filter((word) => word.length >= 2);
    return choices
      .flatMap((book) => {
        const text = `${book.title} ${book.category ?? ""} ${book.description ?? ""}`;
        const word = words.find((found) => text.includes(found));
        return word ? [{ id: book.id, reason: `"${word}"에 어울리는 책입니다.` }] : [];
      })
      .slice(0, limit);
  },
  AI_TIMEOUT_MS,
);
