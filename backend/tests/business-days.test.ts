import { expect, it, vi } from "vitest";
import { endOfBusinessDay } from "../src/business-days.ts";

// 한국 시각에 주문했을 때 영업일 3일째가 끝나는 한국 시각
const deadline = (orderedAt: string) =>
  new Date(endOfBusinessDay(new Date(`${orderedAt}+09:00`), 3).getTime() + 9 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 19);

it.each([
  ["평일이면 다음 날부터 센다", "2027-01-04T10:00:00", "2027-01-07T23:59:59"],
  ["하루가 끝나기 직전", "2027-01-04T23:59:59", "2027-01-07T23:59:59"],
  ["다음 날이 되면 기한도 하루 늘어난다", "2027-01-05T00:00:00", "2027-01-08T23:59:59"],
  ["주말은 세지 않는다", "2027-01-07T10:00:00", "2027-01-12T23:59:59"],
  ["금요일과 주말에 주문하면 기한이 같다 (금)", "2027-01-08T10:00:00", "2027-01-13T23:59:59"],
  ["금요일과 주말에 주문하면 기한이 같다 (일)", "2027-01-10T10:00:00", "2027-01-13T23:59:59"],
  ["해가 바뀌고 새해를 뺀다", "2026-12-30T10:00:00", "2027-01-05T23:59:59"],
  ["설날과 대체공휴일을 뺀다", "2027-02-05T10:00:00", "2027-02-12T23:59:59"],
  ["노동절 대체공휴일과 어린이날을 뺀다", "2027-04-30T10:00:00", "2027-05-07T23:59:59"],
])("%s: %s → %s", (_name, orderedAt, expected) => {
  expect(deadline(orderedAt)).toBe(expected);
});

it("공휴일 목록에 없는 해이면 주말만 빼고 기록을 남긴다", () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  expect(deadline("2030-01-04T10:00:00")).toBe("2030-01-09T23:59:59");
  expect(log).toHaveBeenCalledWith("공휴일 목록에 2030년을 추가해야 합니다.");
  log.mockRestore();
});
