import type { ShelfItem } from "@/lib/api";

const dots = (date: string) => date.replaceAll("-", ".");

// 읽기 시작한 날과 다 읽은 날. 둘 다 비어 있으면 아무것도 보여주지 않는다.
export function ReadingDates({ item: { startedOn, finishedOn } }: { item: Pick<ShelfItem, "startedOn" | "finishedOn"> }) {
  const parts = [startedOn && `${dots(startedOn)} 시작`, finishedOn && `${dots(finishedOn)} 다 읽음`].filter(Boolean);
  return parts.length > 0 && <p className="text-neutral-600">{parts.join(" · ")}</p>;
}
