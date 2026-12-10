import { getLastOccurrenceEnd } from "./period.ts";
import type { SchedulePeriod } from "./recurrence.ts";

export type ProgressStatus = "NOT_STARTED" | "IN_PROGRESS" | "DONE" | "OVERDUE";

// "YYYY-MM-DD HH:mm" 사전순 비교가 시각 순서와 같다
const at = (date: string, time: string): string => `${date} ${time}`;

export function getProgressStatus(
  schedule: SchedulePeriod & { completed: boolean },
  now: { date: string; time: string },
): ProgressStatus {
  if (schedule.completed) return "DONE";
  const n = at(now.date, now.time);
  if (n < at(schedule.startDate, schedule.startTime ?? "00:00"))
    return "NOT_STARTED";
  const end = getLastOccurrenceEnd(schedule);
  return end === null || n <= at(end.date, end.time)
    ? "IN_PROGRESS"
    : "OVERDUE";
}
