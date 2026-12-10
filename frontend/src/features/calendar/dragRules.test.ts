import { describe, expect, it } from "vitest";
import { occ } from "../../test/schedules";
import { canDrag, occurrencesToEvents, shiftOccurrence } from "./calendarAdapter";

// FE-13: 내 비반복 일정만 끌 수 있다(SC-16 1a, Q-29).
describe("canDrag", () => {
  it("내 비반복 일정은 true", () => {
    expect(canDrag(occ())).toBe(true);
    expect(canDrag(occ({ allDay: false, startTime: "10:00", endTime: "11:00" }))).toBe(true);
  });

  it("공유받은 일정은 false", () => {
    expect(canDrag(occ({ providerId: 3, providerName: "제공자" }))).toBe(false);
  });

  it("반복 일정은 false", () => {
    expect(canDrag(occ({ isRecurring: true }))).toBe(false);
  });

  it("공유받은 반복 일정도 false", () => {
    expect(canDrag(occ({ providerId: 3, isRecurring: true }))).toBe(false);
  });
});

describe("shiftOccurrence", () => {
  it("종일은 길이를 유지한 채 날짜만 옮긴다", () => {
    expect(shiftOccurrence(occ({ endDate: "2026-12-11" }), { days: 5, minutes: 0 })).toEqual({
      startDate: "2026-12-15",
      endDate: "2026-12-16",
    });
  });

  it("시간 일정은 길이를 유지하고, 자정을 넘으면 날짜가 올라가며, 거꾸로도 된다", () => {
    const m = occ({ allDay: false, startTime: "22:00", endTime: "23:00" });
    expect(shiftOccurrence(m, { days: 0, minutes: 180 })).toEqual({
      startDate: "2026-12-11",
      startTime: "01:00",
      endDate: "2026-12-11",
      endTime: "02:00",
    });
    expect(shiftOccurrence(m, { days: -1, minutes: -1380 })).toMatchObject({
      startDate: "2026-12-08",
      startTime: "23:00",
    });
  });
});

describe("occurrencesToEvents draggable", () => {
  const list = [occ(), occ({ scheduleId: 2, isRecurring: true })];
  it("draggable이면 끌 수 있는 일정에만 startEditable=true", () => {
    const ev = occurrencesToEvents(list, undefined, true);
    expect(ev.map((e) => (e as { startEditable?: boolean }).startEditable)).toEqual([true, false]);
  });
  it("draggable이 아니면 startEditable을 주지 않는다", () => {
    expect(occurrencesToEvents(list)[0]).not.toHaveProperty("startEditable");
  });
});
