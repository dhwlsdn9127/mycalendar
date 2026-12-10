import type { LocalDate, ScheduleListParams, ShareBox } from "./types";

export const queryKeys = {
  categories: () => ["categories"] as const,
  schedules: (params: ScheduleListParams) => ["schedules", params] as const,
  occurrences: (from: LocalDate, to: LocalDate) => ["occurrences", from, to] as const,
  shareRequests: (box: ShareBox) => ["shareRequests", box] as const,
};
