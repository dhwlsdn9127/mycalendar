// 반복 일정 회차 전개(BR-10, BR-12, Q-05, Q-20). 2026-12-07은 월요일.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  expandOccurrences,
  findLastOccurrence,
} from "../../src/domain/recurrence.ts";
import type {
  Period,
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
const t = (d: string, s: string, e: string, ed = d): Period => ({
  allDay: false,
  startDate: d,
  startTime: s,
  endDate: ed,
  endTime: e,
});
const a = (s: string, e = s): Period => ({
  allDay: true,
  startDate: s,
  startTime: null,
  endDate: e,
  endTime: null,
});

const meeting = (r: Recurrence | null) =>
  timed("2026-12-07", "10:00", "2026-12-07", "11:00", r);
const meetings = (...days: string[]) => days.map((d) => t(d, "10:00", "11:00"));

const cases: {
  name: string;
  schedule: SchedulePeriod;
  range: [string, string];
  expected: Period[];
}[] = [
  {
    name: "R1 BR-10 매일 반복, 시간 유지",
    schedule: meeting(rec("DAILY")),
    range: ["2026-12-10", "2026-12-12"],
    expected: meetings("2026-12-10", "2026-12-11", "2026-12-12"),
  },
  {
    name: "R2 SC-05 매주 월요일",
    schedule: meeting(rec("WEEKLY")),
    range: ["2026-12-01", "2026-12-31"],
    expected: meetings("2026-12-07", "2026-12-14", "2026-12-21", "2026-12-28"),
  },
  {
    name: "R3 SC-05 BR-12 다음 달 조회",
    schedule: meeting(rec("WEEKLY")),
    range: ["2027-01-01", "2027-01-31"],
    expected: meetings("2027-01-04", "2027-01-11", "2027-01-18", "2027-01-25"),
  },
  {
    name: "R4 BR-10 Q-20 31일 매월, 없는 달 건너뜀",
    schedule: allDay("2027-01-31", "2027-01-31", rec("MONTHLY")),
    range: ["2027-01-01", "2027-05-31"],
    expected: [a("2027-01-31"), a("2027-03-31"), a("2027-05-31")],
  },
  {
    name: "R5 Q-20 12/31 매월",
    schedule: allDay("2026-12-31", "2026-12-31", rec("MONTHLY")),
    range: ["2027-01-01", "2027-04-30"],
    expected: [a("2027-01-31"), a("2027-03-31")],
  },
  {
    name: "R6 Q-20 30일 매월, 2월 말일 보정 안 함",
    schedule: allDay("2027-01-30", "2027-01-30", rec("MONTHLY")),
    range: ["2027-02-01", "2027-03-31"],
    expected: [a("2027-03-30")],
  },
  {
    name: "R7 윤일 매년은 윤년에만",
    schedule: allDay("2028-02-29", "2028-02-29", rec("YEARLY")),
    range: ["2028-01-01", "2032-12-31"],
    expected: [a("2028-02-29"), a("2032-02-29")],
  },
  {
    name: "R8 매년 12/25",
    schedule: allDay("2026-12-25", "2026-12-25", rec("YEARLY")),
    range: ["2027-12-01", "2027-12-31"],
    expected: [a("2027-12-25")],
  },
  {
    name: "R9 Q-05 until 이후 회차 없음",
    schedule: meeting(rec("WEEKLY", "2026-12-31")),
    range: ["2026-12-01", "2027-01-31"],
    expected: meetings("2026-12-07", "2026-12-14", "2026-12-21", "2026-12-28"),
  },
  {
    name: "R10 Q-05 until 이후 달 조회는 빈 결과",
    schedule: meeting(rec("WEEKLY", "2026-12-31")),
    range: ["2027-01-01", "2027-01-31"],
    expected: [],
  },
  {
    name: "R11 매일 until 12/10",
    schedule: meeting(rec("DAILY", "2026-12-10")),
    range: ["2026-12-01", "2026-12-31"],
    expected: meetings("2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10"),
  },
  {
    name: "R12 A2 until은 회차 시작에 적용, 회차를 자르지 않음",
    schedule: allDay("2026-12-11", "2026-12-12", rec("WEEKLY", "2026-12-18")),
    range: ["2026-12-19", "2026-12-19"],
    expected: [a("2026-12-18", "2026-12-19")],
  },
  {
    name: "R13 회차 사이 범위는 빈 결과",
    schedule: meeting(rec("WEEKLY")),
    range: ["2026-12-08", "2026-12-13"],
    expected: [],
  },
  {
    name: "R14 시작 전 범위는 빈 결과 (A3)",
    schedule: meeting(rec("WEEKLY")),
    range: ["2026-11-01", "2026-11-30"],
    expected: [],
  },
  {
    name: "R15 범위 전에 시작한 여러 날 회차 포함",
    schedule: allDay("2026-12-07", "2026-12-09", rec("WEEKLY")),
    range: ["2026-12-16", "2026-12-20"],
    expected: [a("2026-12-14", "2026-12-16")],
  },
  {
    name: "R16 자정 넘는 회차 기간 유지",
    schedule: timed("2026-12-07", "22:00", "2026-12-08", "02:00", rec("DAILY")),
    range: ["2026-12-10", "2026-12-10"],
    expected: [
      t("2026-12-09", "22:00", "02:00", "2026-12-10"),
      t("2026-12-10", "22:00", "02:00", "2026-12-11"),
    ],
  },
  {
    name: "R18 윤일 매년, 먼 범위(2100은 평년)",
    schedule: allDay("2028-02-29", "2028-02-29", rec("YEARLY")),
    range: ["2100-01-01", "2104-12-31"],
    expected: [a("2104-02-29")],
  },
  {
    name: "R19 PR-49 미국 DST 경계 날짜 연속",
    schedule: allDay("2027-03-13", "2027-03-13", rec("DAILY")),
    range: ["2027-03-13", "2027-03-15"],
    expected: [a("2027-03-13"), a("2027-03-14"), a("2027-03-15")],
  },
  {
    name: "R20 SC-14 비반복 경계 접촉 포함",
    schedule: allDay("2026-12-09", "2026-12-10"),
    range: ["2026-12-10", "2026-12-16"],
    expected: [a("2026-12-09", "2026-12-10")],
  },
  {
    name: "R21 비반복 범위 밖",
    schedule: allDay("2026-12-17", "2026-12-17"),
    range: ["2026-12-10", "2026-12-16"],
    expected: [],
  },
  {
    name: "R22 비반복 시작=종료 시각",
    schedule: timed("2026-12-10", "10:00", "2026-12-10", "10:00"),
    range: ["2026-12-10", "2026-12-10"],
    expected: [t("2026-12-10", "10:00", "10:00")],
  },
];

describe("expandOccurrences", () => {
  for (const c of cases) {
    test(c.name, () => {
      assert.deepEqual(
        expandOccurrences(c.schedule, { from: c.range[0], to: c.range[1] }),
        c.expected,
      );
    });
  }

  test("R17 먼 범위의 무한 매일 반복도 빠르게 3개 (O(범위))", () => {
    const start = Date.now();
    const out = expandOccurrences(
      allDay("2026-01-01", "2026-01-01", rec("DAILY")),
      {
        from: "2126-01-01",
        to: "2126-01-03",
      },
    );
    assert.deepEqual(out, [a("2126-01-01"), a("2126-01-02"), a("2126-01-03")]);
    assert.ok(Date.now() - start < 500);
  });

  test("A5 from > to 는 빈 결과", () => {
    assert.deepEqual(
      expandOccurrences(meeting(rec("DAILY")), {
        from: "2026-12-12",
        to: "2026-12-10",
      }),
      [],
    );
  });
});

describe("findLastOccurrence", () => {
  test("무한 반복은 null", () => {
    assert.equal(findLastOccurrence(meeting(rec("WEEKLY"))), null);
  });
  test("비반복은 자기 기간", () => {
    assert.deepEqual(
      findLastOccurrence(allDay("2026-12-07", "2026-12-08")),
      a("2026-12-07", "2026-12-08"),
    );
  });
  test("Q-05 until 이하 마지막 회차", () => {
    assert.deepEqual(
      findLastOccurrence(meeting(rec("WEEKLY", "2026-12-31"))),
      t("2026-12-28", "10:00", "11:00"),
    );
  });
});

describe("0~99년", () => {
  test("1900년대로 바뀌지 않고 윤년(0052)도 맞다", () => {
    assert.deepEqual(
      expandOccurrences(allDay("0050-02-28", "0050-03-01", rec("YEARLY")), {
        from: "0050-01-01",
        to: "0052-12-31",
      }),
      [
        a("0050-02-28", "0050-03-01"),
        a("0051-02-28", "0051-03-01"),
        a("0052-02-28", "0052-02-29"),
      ],
    );
  });
});
