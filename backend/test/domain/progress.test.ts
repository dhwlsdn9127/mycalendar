// 진행 상태 판정(도메인 정의서 5.1, BR-28, Q-06, SC-08).
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { getProgressStatus } from "../../src/domain/progress.ts";
import type { ProgressStatus } from "../../src/domain/progress.ts";
import type {
  Recurrence,
  SchedulePeriod,
} from "../../src/domain/recurrence.ts";

type S = SchedulePeriod & { completed: boolean };
const timed = (
  startDate: string,
  startTime: string,
  endDate: string,
  endTime: string,
  recurrence: Recurrence | null = null,
  completed = false,
): S => ({
  allDay: false,
  startDate,
  startTime,
  endDate,
  endTime,
  recurrence,
  completed,
});
const allDay = (
  startDate: string,
  endDate: string,
  recurrence: Recurrence | null = null,
  completed = false,
): S => ({
  allDay: true,
  startDate,
  startTime: null,
  endDate,
  endTime: null,
  recurrence,
  completed,
});
const rec = (
  frequency: Recurrence["frequency"],
  untilDate: string | null = null,
): Recurrence => ({
  frequency,
  untilDate,
});
const now = (date: string, time: string) => ({ date, time });

const meeting = (r: Recurrence | null) =>
  timed("2026-12-07", "10:00", "2026-12-07", "11:00", r);
const NOW = now("2026-12-08", "12:00");

describe("getProgressStatus", () => {
  test("G1 BR-28 완료는 기간과 무관하게 DONE", () => {
    const list: S[] = [
      {
        ...timed("2027-01-01", "09:00", "2027-01-01", "10:00"),
        completed: true,
      },
      {
        ...timed("2026-12-08", "09:00", "2026-12-08", "18:00"),
        completed: true,
      },
      {
        ...timed("2026-12-01", "09:00", "2026-12-01", "10:00"),
        completed: true,
      },
      { ...allDay("2026-12-01", "2026-12-01", rec("DAILY")), completed: true },
    ];
    for (const s of list) assert.equal(getProgressStatus(s, NOW), "DONE");
  });

  const cases: {
    name: string;
    schedule: S;
    now: [string, string];
    expected: ProgressStatus;
  }[] = [
    ...(
      [
        ["08:59", "NOT_STARTED"],
        ["09:00", "IN_PROGRESS"],
        ["12:00", "IN_PROGRESS"],
        ["12:01", "OVERDUE"],
      ] as const
    ).map(([tm, expected]) => ({
      name: `G2 12/08 09:00~12:00, now ${tm}`,
      schedule: timed("2026-12-08", "09:00", "2026-12-08", "12:00"),
      now: ["2026-12-08", tm] as [string, string],
      expected: expected as ProgressStatus,
    })),
    ...(
      [
        ["2026-12-07", "23:59", "NOT_STARTED"],
        ["2026-12-08", "00:00", "IN_PROGRESS"],
        ["2026-12-08", "23:59", "IN_PROGRESS"],
        ["2026-12-09", "00:00", "OVERDUE"],
      ] as const
    ).map(([d, tm, expected]) => ({
      name: `G3 Q-06 종일 12/08, now ${d} ${tm}`,
      schedule: allDay("2026-12-08", "2026-12-08"),
      now: [d, tm] as [string, string],
      expected: expected as ProgressStatus,
    })),
    {
      name: "G4 무한 반복은 먼 미래에도 IN_PROGRESS",
      schedule: allDay("2020-01-01", "2020-01-01", rec("DAILY")),
      now: ["2126-01-01", "00:00"],
      expected: "IN_PROGRESS",
    },
    {
      name: "G4 무한 반복도 시작 전이면 NOT_STARTED",
      schedule: allDay("2020-01-01", "2020-01-01", rec("DAILY")),
      now: ["2019-12-31", "23:59"],
      expected: "NOT_STARTED",
    },
    {
      name: "G5 팀회의 until 12/31, 12/08 12:00 (회차 사이)",
      schedule: meeting(rec("WEEKLY", "2026-12-31")),
      now: ["2026-12-08", "12:00"],
      expected: "IN_PROGRESS",
    },
    {
      name: "G5 팀회의 마지막 회차 12/28 11:00",
      schedule: meeting(rec("WEEKLY", "2026-12-31")),
      now: ["2026-12-28", "11:00"],
      expected: "IN_PROGRESS",
    },
    {
      name: "G5 팀회의 마지막 회차 12/28 11:01",
      schedule: meeting(rec("WEEKLY", "2026-12-31")),
      now: ["2026-12-28", "11:01"],
      expected: "OVERDUE",
    },
    {
      name: "G5 팀회의 until 12/31 12:00",
      schedule: meeting(rec("WEEKLY", "2026-12-31")),
      now: ["2026-12-31", "12:00"],
      expected: "OVERDUE",
    },
    {
      name: "G6 시작=종료 시각 10:00",
      schedule: timed("2026-12-10", "10:00", "2026-12-10", "10:00"),
      now: ["2026-12-10", "10:00"],
      expected: "IN_PROGRESS",
    },
  ];
  for (const c of cases) {
    test(c.name, () => {
      assert.equal(
        getProgressStatus(c.schedule, now(c.now[0], c.now[1])),
        c.expected,
      );
    });
  }

  test("SC-08 now 12/08 12:00 에서 X OVERDUE, Y OVERDUE, Z IN_PROGRESS", () => {
    const x = timed("2026-12-05", "09:00", "2026-12-05", "18:00");
    const y = allDay("2026-12-07", "2026-12-07");
    const z = timed("2026-12-08", "09:00", "2026-12-08", "12:00");
    assert.deepEqual(
      [x, y, z].map((s) => getProgressStatus(s, NOW)),
      ["OVERDUE", "OVERDUE", "IN_PROGRESS"],
    );
  });
});
