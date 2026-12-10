import { afterEach, describe, expect, it } from "vitest";
import { occ } from "../../test/schedules";
import {
  occurrenceAriaLabel,
  occurrenceTimeText,
  occurrencesToEvents,
  toQueryRange,
  VIEW_TYPES,
} from "./calendarAdapter";

const timed = occ({
  scheduleId: 3,
  title: "주간 보고",
  allDay: false,
  startDate: "2026-12-10",
  startTime: "09:00",
  endDate: "2026-12-10",
  endTime: "10:00",
  categoryName: "업무",
});

describe("occurrencesToEvents (FE-05)", () => {
  it("빈 목록은 빈 배열", () => {
    expect(occurrencesToEvents([])).toEqual([]);
  });

  it("종일 일정: 날짜 문자열 그대로, end는 종료일 다음 날(배타), allDay=true", () => {
    const [e] = occurrencesToEvents([occ({ title: "치과" })]);
    expect(e).toMatchObject({
      title: "치과",
      start: "2026-12-10",
      end: "2026-12-11",
      allDay: true,
    });
    expect(e!.extendedProps.occurrence.scheduleId).toBe(1);
  });

  it("시간 일정: YYYY-MM-DDTHH:mm 그대로(오프셋·Z 없음), allDay=false", () => {
    const [e] = occurrencesToEvents([timed]);
    expect(e).toMatchObject({ start: "2026-12-10T09:00", end: "2026-12-10T10:00", allDay: false });
    expect(e!.start).not.toMatch(/Z|[+-]\d\d:\d\d$/);
  });

  it("다일 기간: 종일은 월·연 경계를 넘어도 end가 올바르다", () => {
    const [a, b, c] = occurrencesToEvents([
      occ({ startDate: "2026-12-07", endDate: "2026-12-09" }),
      occ({ startDate: "2026-12-30", endDate: "2026-12-31" }),
      occ({ startDate: "2028-02-28", endDate: "2028-02-29" }),
    ]);
    expect(a).toMatchObject({ start: "2026-12-07", end: "2026-12-10" });
    expect(b).toMatchObject({ start: "2026-12-30", end: "2027-01-01" });
    expect(c).toMatchObject({ start: "2028-02-28", end: "2028-03-01" });
  });

  it("다일 시간 일정은 시작·종료 날짜와 시간을 각각 유지한다", () => {
    const [e] = occurrencesToEvents([
      occ({
        allDay: false,
        startDate: "2026-12-09",
        startTime: "22:00",
        endDate: "2026-12-10",
        endTime: "02:00",
      }),
    ]);
    expect(e).toMatchObject({ start: "2026-12-09T22:00", end: "2026-12-10T02:00", allDay: false });
  });

  it("allDay=false여도 시간이 null이면 종일로 안전하게 처리한다", () => {
    const [e] = occurrencesToEvents([occ({ allDay: false })]);
    expect(e).toMatchObject({ allDay: true, start: "2026-12-10", end: "2026-12-11" });
  });

  it("반복 회차는 같은 일정이어도 회차마다 id가 다르고 원본 회차 정보(isRecurring)를 보존한다", () => {
    const events = occurrencesToEvents([
      occ({ scheduleId: 5, isRecurring: true, startDate: "2026-12-07", endDate: "2026-12-07" }),
      occ({ scheduleId: 5, isRecurring: true, startDate: "2026-12-14", endDate: "2026-12-14" }),
    ]);
    expect(new Set(events.map((e) => e.id)).size).toBe(2);
    expect(events.every((e) => e.extendedProps.occurrence.isRecurring)).toBe(true);
    expect(events.map((e) => e.extendedProps.occurrence.scheduleId)).toEqual([5, 5]);
  });

  it("입력 배열·객체를 변경하지 않는다", () => {
    const src = [timed];
    const snap = JSON.stringify(src);
    occurrencesToEvents(src);
    expect(JSON.stringify(src)).toBe(snap);
  });
});

describe("시간대 독립 (NFR-10, PR-26)", () => {
  const original = process.env.TZ;
  afterEach(() => {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  });
  const input = [
    occ({ startDate: "2026-12-31", endDate: "2027-01-01" }),
    timed,
    occ({
      allDay: false,
      startDate: "2026-03-08",
      startTime: "02:30",
      endDate: "2026-03-08",
      endTime: "03:30",
    }),
  ];

  it("UTC·America/New_York·Asia/Seoul·Pacific/Kiritimati에서 결과가 동일하다", () => {
    const results = [
      "UTC",
      "America/New_York",
      "Asia/Seoul",
      "Pacific/Kiritimati",
      "Pacific/Pago_Pago",
    ].map((tz) => {
      process.env.TZ = tz;
      // 환경이 TZ 변경을 지원하면 Date 해석도 달라진다는 것을 확인(테스트 유효성).
      return {
        tz,
        offset: new Date(2026, 6, 1).getTimezoneOffset(),
        events: JSON.stringify(occurrencesToEvents(input)),
        range: JSON.stringify(toQueryRange("2026-11-29T00:00:00", "2027-01-10T00:00:00")),
      };
    });
    expect(new Set(results.map((r) => r.offset)).size).toBeGreaterThan(1); // TZ 전환이 실제로 적용됨
    expect(new Set(results.map((r) => r.events)).size).toBe(1);
    expect(new Set(results.map((r) => r.range)).size).toBe(1);
    expect(results[0]!.events).toContain('"start":"2026-12-31"');
    expect(results[0]!.events).toContain('"start":"2026-03-08T02:30"');
  });
});

describe("toQueryRange", () => {
  it("라이브러리 표시 범위(끝 배타)를 API 범위(끝 포함, 날짜)로 바꾼다", () => {
    expect(toQueryRange("2026-11-29T00:00:00", "2027-01-10T00:00:00")).toEqual({
      from: "2026-11-29",
      to: "2027-01-09",
    });
    expect(toQueryRange("2026-12-07", "2026-12-14")).toEqual({
      from: "2026-12-07",
      to: "2026-12-13",
    });
  });

  it("월·연 경계와 윤일을 올바르게 처리한다", () => {
    expect(toQueryRange("2027-01-01", "2027-01-02").to).toBe("2027-01-01");
    expect(toQueryRange("2028-02-01", "2028-03-01").to).toBe("2028-02-29");
  });

  it("월 뷰의 42일 화면은 62일 상한 안이다", () => {
    const r = toQueryRange("2026-11-29", "2027-01-10");
    expect(r).toEqual({ from: "2026-11-29", to: "2027-01-09" });
  });
});

describe("표시 문구·뷰 타입", () => {
  it("occurrenceTimeText: 종일이면 null, 아니면 시작 시간", () => {
    expect(occurrenceTimeText(occ())).toBeNull();
    expect(occurrenceTimeText(timed)).toBe("09:00");
  });

  it("occurrenceAriaLabel: 제목·시간(종일)·반복·카테고리/제공자를 포함한다", () => {
    expect(occurrenceAriaLabel(occ({ title: "치과" }))).toBe("치과, 종일, 기본");
    expect(occurrenceAriaLabel({ ...timed, isRecurring: true })).toBe(
      "주간 보고, 09:00~10:00, 반복, 업무",
    );
    expect(occurrenceAriaLabel(occ({ providerId: 2, providerName: "민수" }))).toBe(
      "기본 일정, 종일, 민수",
    );
  });

  it("VIEW_TYPES는 월/주/일을 라이브러리 뷰 이름에 대응시킨다", () => {
    expect(VIEW_TYPES).toEqual({ month: "dayGridMonth", week: "timeGridWeek", day: "timeGridDay" });
  });
});
