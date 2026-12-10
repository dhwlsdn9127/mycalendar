import { request } from "./client";
import type {
  Items,
  LocalDate,
  Occurrence,
  Schedule,
  ScheduleCreateRequest,
  ScheduleListParams,
  ScheduleUpdateRequest,
} from "./types";

export const listSchedules = (params: ScheduleListParams = {}) =>
  request<Items<Schedule>>("/v1/schedules", { query: { ...params } }).then((r) => r.items);

export const createSchedule = (body: ScheduleCreateRequest) =>
  request<Schedule>("/v1/schedules", { method: "POST", body });

export const getSchedule = (scheduleId: number) => request<Schedule>(`/v1/schedules/${scheduleId}`);

export const updateSchedule = (scheduleId: number, body: ScheduleUpdateRequest) =>
  request<Schedule>(`/v1/schedules/${scheduleId}`, { method: "PATCH", body });

export const deleteSchedule = (scheduleId: number) =>
  request<void>(`/v1/schedules/${scheduleId}`, { method: "DELETE" });

export const setScheduleCompletion = (scheduleId: number, completed: boolean) =>
  request<Schedule>(`/v1/schedules/${scheduleId}/completion`, {
    method: "PUT",
    body: { completed },
  });

export const listOccurrences = (from: LocalDate, to: LocalDate) =>
  request<Items<Occurrence>>("/v1/calendar/occurrences", { query: { from, to } }).then(
    (r) => r.items,
  );
