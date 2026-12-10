import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { setScheduleCompletion, listSchedules } from "../../api/schedules";
import { queryKeys } from "../../api/queryKeys";
import type { LocalDate, ProgressStatus, Schedule, ScheduleListParams } from "../../api/types";
import { isValidDate } from "../../lib/dateString";

/** 필터 UI 상태(SCR-04). 비어 있는 조건은 적용하지 않는다(BR-22). */
export interface ScheduleFilterState {
  mine: boolean;
  providerIds: number[];
  categoryIds: number[];
  statuses: ProgressStatus[];
  from: string;
  to: string;
}

export interface ScheduleSort {
  sort: "start" | "end";
  order: "asc" | "desc";
}

export const EMPTY_FILTER: ScheduleFilterState = {
  mine: false,
  providerIds: [],
  categoryIds: [],
  statuses: [],
  from: "",
  to: "",
};

export const DEFAULT_SORT: ScheduleSort = { sort: "start", order: "asc" };

export const hasFilter = (f: ScheduleFilterState) =>
  f.mine ||
  f.providerIds.length + f.categoryIds.length + f.statuses.length > 0 ||
  !!(f.from || f.to);

/** 기간은 둘 다 유효한 날짜이고 시작 ≤ 종료일 때만 쓴다(서버는 한쪽만 주면 400). 날짜 문자열 비교는 사전순이 곧 시간순이다. */
export const isRangeReversed = (f: ScheduleFilterState) => !!f.from && !!f.to && f.from > f.to;

export function toListParams(f: ScheduleFilterState, s: ScheduleSort): ScheduleListParams {
  const params: ScheduleListParams = { sort: s.sort, order: s.order };
  if (f.mine) params.mine = true;
  if (f.providerIds.length) params.providerId = f.providerIds;
  if (f.categoryIds.length) params.categoryId = f.categoryIds;
  if (f.statuses.length) params.progressStatus = f.statuses;
  if (isValidDate(f.from) && isValidDate(f.to) && !isRangeReversed(f)) {
    params.from = f.from as LocalDate;
    params.to = f.to as LocalDate;
  }
  return params;
}

export const useScheduleList = (params: ScheduleListParams) =>
  useQuery({ queryKey: queryKeys.schedules(params), queryFn: () => listSchedules(params) });

type Snapshot = [readonly unknown[], Schedule[] | undefined][];

/** 완료 토글(내 일정만). 낙관적으로 바꾸고, 실패하면 되돌린 뒤 오류를 던진다. */
export function useToggleCompletion() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ scheduleId, completed }: { scheduleId: number; completed: boolean }) =>
      setScheduleCompletion(scheduleId, completed),
    onMutate: async ({ scheduleId, completed }) => {
      await qc.cancelQueries({ queryKey: ["schedules"] });
      const snapshot = qc.getQueriesData<Schedule[]>({ queryKey: ["schedules"] }) as Snapshot;
      qc.setQueriesData<Schedule[]>({ queryKey: ["schedules"] }, (list) =>
        Array.isArray(list)
          ? list.map((s) =>
              s.scheduleId === scheduleId
                ? { ...s, completed, progressStatus: completed ? "DONE" : s.progressStatus }
                : s,
            )
          : list,
      );
      return { snapshot };
    },
    onError: (_e, _v, ctx) => ctx?.snapshot.forEach(([key, data]) => qc.setQueryData(key, data)),
    onSettled: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ["schedules"] }),
        qc.invalidateQueries({ queryKey: ["occurrences"] }),
      ]),
  });
}
