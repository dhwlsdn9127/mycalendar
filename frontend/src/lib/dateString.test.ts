import { afterEach, describe, expect, it, vi } from "vitest";
import {
  addDays,
  addMonths,
  diffDays,
  isValidDate,
  parseDate,
  startOfMonth,
  startOfWeek,
  todayKst,
  weekday,
  weekdayLabel,
} from "./dateString";

describe("dateString (PR-26, Date 없는 날짜 연산)", () => {
  it("parseDate/isValidDate: 형식·달력 유효성", () => {
    expect(parseDate("2026-12-10")).toEqual([2026, 12, 10]);
    expect(isValidDate("2028-02-29")).toBe(true);
    for (const bad of [
      "2026-02-29",
      "2026-13-01",
      "2026-12-32",
      "2026-1-1",
      "",
      "abc",
      "2026-12-10T00:00",
    ]) {
      expect(isValidDate(bad), bad).toBe(false);
    }
  });

  it("addDays: 월·연·윤년 경계와 음수", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-01-01", -1)).toBe("2026-12-31");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2027-02-28", 1)).toBe("2027-03-01");
    expect(addDays("2026-12-10", 0)).toBe("2026-12-10");
    expect(addDays("2026-12-10", 62)).toBe("2027-02-10");
  });

  it("addDays: 잘못된 날짜는 RangeError", () => {
    expect(() => addDays("2026-02-30", 1)).toThrow(RangeError);
  });

  it("addMonths: 말일로 맞춘다", () => {
    expect(addMonths("2026-12-31", 2)).toBe("2027-02-28");
    expect(addMonths("2028-01-31", 1)).toBe("2028-02-29");
    expect(addMonths("2026-12-15", 1)).toBe("2027-01-15");
    expect(addMonths("2026-01-15", -1)).toBe("2025-12-15");
    expect(addMonths("2026-11-30", 1)).toBe("2026-12-30");
    expect(addMonths("2026-12-10", -12)).toBe("2025-12-10");
  });

  it("startOfMonth·weekday·startOfWeek·weekdayLabel", () => {
    expect(startOfMonth("2026-12-10")).toBe("2026-12-01");
    expect(weekday("2026-12-09")).toBe(3); // 수요일
    expect(weekdayLabel("2026-12-08")).toBe("화");
    expect(weekdayLabel("2026-12-06")).toBe("일");
    expect(startOfWeek("2026-12-09")).toBe("2026-12-06");
    expect(startOfWeek("2026-12-06")).toBe("2026-12-06");
    expect(startOfWeek("2027-01-01")).toBe("2026-12-27");
    expect(weekday("1969-12-31")).toBe(3);
  });

  it("diffDays", () => {
    expect(diffDays("2026-11-29", "2027-01-09")).toBe(41);
    expect(diffDays("2026-12-10", "2026-12-10")).toBe(0);
    expect(diffDays("2026-12-10", "2026-12-01")).toBe(-9);
  });
});

describe("todayKst", () => {
  afterEach(() => vi.useRealTimers());

  it("UTC 15:00 이후는 KST 다음 날이다", () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-09T15:00:00Z") });
    expect(todayKst()).toBe("2026-12-10");
    vi.setSystemTime(new Date("2026-12-09T14:59:00Z"));
    expect(todayKst()).toBe("2026-12-09");
  });

  it("process TZ와 무관하다", () => {
    const original = process.env.TZ;
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-09T15:00:00Z") });
    try {
      for (const tz of ["UTC", "America/New_York", "Pacific/Kiritimati"]) {
        process.env.TZ = tz;
        expect(todayKst(), tz).toBe("2026-12-10");
      }
    } finally {
      if (original === undefined) delete process.env.TZ;
      else process.env.TZ = original;
    }
  });
});
