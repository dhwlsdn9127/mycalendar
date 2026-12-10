import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createSchedule, updateSchedule } from "../../api/schedules";
import type { Occurrence, ScheduleCreateRequest, ScheduleUpdateRequest } from "../../api/types";
import type { shiftOccurrence } from "../calendar/calendarAdapter";

/** 일정이 바뀌면 목록·캘린더 회차·(상세) 쿼리를 모두 다시 조회한다(PR-17). 키 접두사로 무효화한다. */
function useInvalidateSchedules() {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ["schedules"] }),
      qc.invalidateQueries({ queryKey: ["occurrences"] }),
    ]);
}

export function useCreateSchedule() {
  const invalidate = useInvalidateSchedules();
  return useMutation({
    mutationFn: (body: ScheduleCreateRequest) => createSchedule(body),
    onSuccess: invalidate,
  });
}

export function useUpdateSchedule() {
  const invalidate = useInvalidateSchedules();
  return useMutation({
    mutationFn: ({ scheduleId, body }: { scheduleId: number; body: ScheduleUpdateRequest }) =>
      updateSchedule(scheduleId, body),
    onSuccess: invalidate,
  });
}

type Cached = [readonly unknown[], Occurrence[] | undefined][];

/** 캘린더 드래그 이동: 캐시의 회차를 먼저 옮기고, 실패하면 되돌린다(PR-17). */
export function useMoveSchedule() {
  const qc = useQueryClient();
  const invalidate = useInvalidateSchedules();
  return useMutation({
    mutationFn: ({
      scheduleId,
      to,
    }: {
      scheduleId: number;
      to: ReturnType<typeof shiftOccurrence>;
    }) => updateSchedule(scheduleId, { allDay: to.startTime === undefined, ...to }),
    onMutate: async ({ scheduleId, to }): Promise<{ prev: Cached }> => {
      await qc.cancelQueries({ queryKey: ["occurrences"] });
      const prev = qc.getQueriesData<Occurrence[]>({ queryKey: ["occurrences"] });
      qc.setQueriesData<Occurrence[]>({ queryKey: ["occurrences"] }, (list) =>
        list?.map((o) => (o.scheduleId === scheduleId ? { ...o, ...to } : o)),
      );
      return { prev };
    },
    onError: (_e, _v, ctx) => ctx?.prev.forEach(([key, data]) => qc.setQueryData(key, data)),
    onSettled: invalidate,
  });
}
