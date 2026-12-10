// 조회 범위 겹침(SC-14)과 마지막 회차 종료(BR-28 근거). 범위 기본 12/10~12/16.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  getLastOccurrenceEnd,
  overlapsRange,
} from "../../src/domain/period.ts";
import { expandOccurrences } from "../../src/domain/recurrence.ts";
import type {
  Recurrence,
  SchedulePeriod,
} from "../../src/domain/recurrence.ts";

const timed = (
  startDate: string,
  startTime: string,
  endDate: string,
  endTime: string,
  recurrence: Recurrence | null = null,
): SchedulePeriod => ({
  allDay: false,
  startDate,
  startTime,
  endDate,
  endTime,
  recurrence,
});
const allDay = (
  startDate: string,
  endDate: string,
  recurrence: Recurrence | null = null,
): SchedulePeriod => ({
  allDay: true,
  startDate,
  startTime: null,
  endDate,
  endTime: null,
  recurrence,
});
const rec = (
  frequency: Recurrence["frequency"],
  untilDate: string | null = null,
): Recurrence => ({
  frequency,
  untilDate,
});

const RANGE = { from: "2026-12-10", to: "2026-12-16" };

describe("overlapsRange", () => {
  const cases: {
    name: string;
    schedule: SchedulePeriod;
    range?: { from: string; to: string };
    expected: boolean;
  }[] = [
    {
      name: "P1 SC-14 12/01 매주 반복이 범위 안 12/15에 발생",
      schedule: timed(
        "2026-12-01",
        "10:00",
        "2026-12-01",
        "11:00",
        rec("WEEKLY"),
      ),
      expected: true,
    },
    {
      name: "P2 종일 12/09~12/10 종료일이 범위 시작일",
      schedule: allDay("2026-12-09", "2026-12-10"),
      expected: true,
    },
    {
      name: "P3 종일 12/17 범위 밖",
      schedule: allDay("2026-12-17", "2026-12-17"),
      expected: false,
    },
    {
      name: "P4 12/09 23:00~12/10 00:00 경계 접촉 포함",
      schedule: timed("2026-12-09", "23:00", "2026-12-10", "00:00"),
      expected: true,
    },
    {
      name: "P5 A1 종일 12/09 는 12/10 조회에 미포함",
      schedule: allDay("2026-12-09", "2026-12-09"),
      expected: false,
    },
    {
      name: "P6 12/17 00:00~01:00 범위 밖",
      schedule: timed("2026-12-17", "00:00", "2026-12-17", "01:00"),
      expected: false,
    },
    {
      name: "P7 12/16 23:59 범위 마지막 분 포함",
      schedule: timed("2026-12-16", "23:59", "2026-12-16", "23:59"),
      expected: true,
    },
    {
      name: "P8 범위를 덮는 종일 일정",
      schedule: allDay("2026-12-01", "2026-12-31"),
      expected: true,
    },
    {
      name: "P9 12/01 매주 반복, 회차 사이 범위",
      schedule: timed(
        "2026-12-01",
        "10:00",
        "2026-12-01",
        "11:00",
        rec("WEEKLY"),
      ),
      range: { from: "2026-12-16", to: "2026-12-21" },
      expected: false,
    },
    {
      name: "P10 until 12/08 종료된 반복",
      schedule: timed(
        "2026-12-01",
        "10:00",
        "2026-12-01",
        "11:00",
        rec("WEEKLY", "2026-12-08"),
      ),
      expected: false,
    },
    {
      name: "P11 Q-20 1/31 매월 반복, 2월 범위",
      schedule: allDay("2027-01-31", "2027-01-31", rec("MONTHLY")),
      range: { from: "2027-02-01", to: "2027-02-28" },
      expected: false,
    },
  ];
  for (const c of cases) {
    test(c.name, () => {
      assert.equal(overlapsRange(c.schedule, c.range ?? RANGE), c.expected);
    });
  }
});

describe("getLastOccurrenceEnd", () => {
  const cases: {
    name: string;
    schedule: SchedulePeriod;
    expected: { date: string; time: string } | null;
  }[] = [
    {
      name: "L1 비반복 시간 일정",
      schedule: timed("2026-12-05", "09:00", "2026-12-05", "18:00"),
      expected: { date: "2026-12-05", time: "18:00" },
    },
    {
      name: "L2 종일은 24:00",
      schedule: allDay("2026-12-07", "2026-12-07"),
      expected: { date: "2026-12-07", time: "24:00" },
    },
    {
      name: "L3 무한 반복은 null",
      schedule: timed(
        "2026-12-07",
        "10:00",
        "2026-12-07",
        "11:00",
        rec("WEEKLY"),
      ),
      expected: null,
    },
    {
      name: "L4 Q-05 팀회의 until 12/31 마지막은 12/28",
      schedule: timed(
        "2026-12-07",
        "10:00",
        "2026-12-07",
        "11:00",
        rec("WEEKLY", "2026-12-31"),
      ),
      expected: { date: "2026-12-28", time: "11:00" },
    },
    {
      name: "L5 Q-20 매월 31일, 2월 건너뜀",
      schedule: allDay(
        "2027-01-31",
        "2027-01-31",
        rec("MONTHLY", "2027-02-28"),
      ),
      expected: { date: "2027-01-31", time: "24:00" },
    },
    {
      name: "L6 윤일 매년, until 전 윤년 없음",
      schedule: allDay("2028-02-29", "2028-02-29", rec("YEARLY", "2031-12-31")),
      expected: { date: "2028-02-29", time: "24:00" },
    },
    {
      name: "L7 A2 마지막 회차가 until을 넘어가도 자르지 않음",
      schedule: allDay("2026-12-11", "2026-12-12", rec("WEEKLY", "2026-12-18")),
      expected: { date: "2026-12-19", time: "24:00" },
    },
    {
      name: "L8 until = 시작일이면 첫 회차 종료",
      schedule: timed(
        "2026-12-07",
        "10:00",
        "2026-12-07",
        "11:00",
        rec("DAILY", "2026-12-07"),
      ),
      expected: { date: "2026-12-07", time: "11:00" },
    },
  ];
  for (const c of cases) {
    test(c.name, () => {
      assert.deepEqual(getLastOccurrenceEnd(c.schedule), c.expected);
    });
  }
});

describe("넓은 조회 범위", () => {
  const daily = allDay("2000-01-01", "2000-01-01", rec("DAILY"));
  const wide = { from: "0001-01-01", to: "9999-12-31" };

  test("W1 매일 무한 반복 + 0001~9999 범위도 overlapsRange는 즉시 true", () => {
    const t = Date.now();
    assert.equal(overlapsRange(daily, wide), true);
    assert.ok(Date.now() - t < 1000, "1초 안에 끝나야 한다");
  });

  test("W2 expandOccurrences max=1은 1건만 만든다", () => {
    const t = Date.now();
    assert.equal(expandOccurrences(daily, wide, 1).length, 1);
    assert.ok(Date.now() - t < 1000, "1초 안에 끝나야 한다");
  });
});
