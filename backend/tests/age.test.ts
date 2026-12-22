import { describe, expect, it } from "vitest";
import { ageOn, todayInKorea } from "../src/modules/users/age.ts";

describe("만 나이", () => {
  it.each([
    ["2012-12-23", 13], // 생일 하루 전
    ["2012-12-22", 14], // 생일 당일
    ["2012-12-21", 14], // 생일 다음 날
  ])("%s에 태어났으면 2026-12-22에 만 %i세이다", (birthDate, age) => {
    expect(ageOn(birthDate, "2026-12-22")).toBe(age);
  });

  it("한국 시각으로 날짜가 바뀐다", () => {
    expect(todayInKorea(new Date("2026-12-21T14:59:59Z"))).toBe("2026-12-21");
    expect(todayInKorea(new Date("2026-12-21T15:00:00Z"))).toBe("2026-12-22");
  });
});
