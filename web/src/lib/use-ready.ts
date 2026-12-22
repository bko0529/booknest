import { useSyncExternalStore } from "react";

const noSubscribe = () => () => {};

// 자바스크립트가 준비되기 전에 제출하면 브라우저가 폼을 직접 보낸다. 준비될 때까지 버튼을 막는 데 쓴다.
export function useReady(): boolean {
  return useSyncExternalStore(noSubscribe, () => true, () => false);
}
