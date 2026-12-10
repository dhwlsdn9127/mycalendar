import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { deleteSchedule, getSchedule, setScheduleCompletion } from "../../api/schedules";
import type { Schedule } from "../../api/types";

// ["schedules", ...] 접두사라 useSchedules의 목록 무효화(["schedules"])가 상세도 함께 갱신한다.
const detailKey = (id: number) => ["schedules", "detail", id] as const;

function useInvalidateLists() {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ["schedules"] }),
      qc.invalidateQueries({ queryKey: ["occurrences"] }),
    ]);
}

/** 일정 상세. 403/404는 ApiError로 오며 재시도하지 않는다(queryClient 기본값). */
export const useSchedule = (scheduleId: number) =>
  useQuery({ queryKey: detailKey(scheduleId), queryFn: () => getSchedule(scheduleId) });

/** 완료 토글: 상세를 낙관적으로 바꾸고, 실패하면 되돌린다. 성공하면 서버 응답을 반영하고 목록·회차를 다시 조회한다. */
export function useToggleCompletion(scheduleId: number) {
  const qc = useQueryClient();
  const invalidate = useInvalidateLists();
  return useMutation({
    mutationFn: (completed: boolean) => setScheduleCompletion(scheduleId, completed),
    onMutate: async (completed) => {
      await qc.cancelQueries({ queryKey: detailKey(scheduleId) });
      const previous = qc.getQueryData<Schedule>(detailKey(scheduleId));
      if (previous)
        qc.setQueryData(detailKey(scheduleId), {
          ...previous,
          completed,
          // 취소 시 상태는 서버가 현재 시각으로 다시 계산한다(BR-28). 응답 전까지는 이전 라벨을 둔다.
          progressStatus: completed ? "DONE" : previous.progressStatus,
        });
      return { previous };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.previous) qc.setQueryData(detailKey(scheduleId), ctx.previous);
    },
    onSuccess: (saved) => qc.setQueryData(detailKey(scheduleId), saved),
    onSettled: invalidate,
  });
}

export function useDeleteSchedule(scheduleId: number) {
  const qc = useQueryClient();
  const invalidate = useInvalidateLists();
  return useMutation({
    mutationFn: () => deleteSchedule(scheduleId),
    onSuccess: async () => {
      qc.removeQueries({ queryKey: detailKey(scheduleId) });
      await invalidate();
    },
  });
}
