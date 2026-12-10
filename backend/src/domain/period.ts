import { expandOccurrences, findLastOccurrence } from "./recurrence.ts";
import type { DateRange, SchedulePeriod } from "./recurrence.ts";

export function overlapsRange(
  schedule: SchedulePeriod,
  range: DateRange,
): boolean {
  return expandOccurrences(schedule, range, 1).length > 0;
}

// 종일 일정의 종료는 그날의 끝("24:00"), 무한 반복은 null
export function getLastOccurrenceEnd(
  schedule: SchedulePeriod,
): { date: string; time: string } | null {
  const last = findLastOccurrence(schedule);
  return last === null
    ? null
    : { date: last.endDate, time: last.endTime ?? "24:00" };
}
