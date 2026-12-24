import { useLayoutEffect, useState } from "react";

// 완료 안내 문구. Next.js는 떠난 화면의 상태를 기억하므로, 다시 들어왔을 때
// 안내가 아니라 입력칸이 나오도록 화면을 떠날 때 비운다.
export function useDone() {
  const state = useState("");
  const setDone = state[1];
  useLayoutEffect(() => () => setDone(""), [setDone]);
  return state;
}
