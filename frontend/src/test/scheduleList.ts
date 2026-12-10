import { http, HttpResponse } from "msw";
import type { Schedule, ShareRequest } from "../api/types";
import { API_BASE, errorBody } from "./fixtures";
import { sched, type ApiFail } from "./schedules";
import { server } from "./server";

/** 일정 목록 서버. 요청마다 쿼리를 기록하고, 완료 PUT은 gate로 지연·실패시킬 수 있다. */
export function mockScheduleListServer(
  items: Schedule[] = [],
  opts: {
    listFail?: () => ApiFail | undefined;
    completionFail?: ApiFail;
    gate?: Promise<void>;
  } = {},
) {
  const state = {
    items,
    calls: [] as URLSearchParams[],
    completions: [] as { id: number; completed: boolean }[],
  };
  server.use(
    http.get(`${API_BASE}/v1/schedules`, ({ request }) => {
      state.calls.push(new URL(request.url).searchParams);
      const f = opts.listFail?.();
      if (f) return HttpResponse.json(errorBody(f.code), { status: f.status });
      return HttpResponse.json({ items: state.items });
    }),
    http.put(`${API_BASE}/v1/schedules/:id/completion`, async ({ request, params }) => {
      const body = (await request.json()) as { completed: boolean };
      const id = Number(params.id);
      state.completions.push({ id, completed: body.completed });
      await opts.gate;
      const f = opts.completionFail;
      if (f) return HttpResponse.json(errorBody(f.code), { status: f.status });
      state.items = state.items.map((s) =>
        s.scheduleId === id
          ? {
              ...s,
              completed: body.completed,
              progressStatus: body.completed ? "DONE" : "IN_PROGRESS",
            }
          : s,
      );
      return HttpResponse.json(state.items.find((s) => s.scheduleId === id));
    }),
  );
  return Object.assign(state, { last: () => state.calls[state.calls.length - 1]! });
}

export const sentRequest = (
  userId: number,
  name: string,
  status: ShareRequest["status"] = "APPROVED",
): ShareRequest => ({
  shareRequestId: 1000 + userId,
  requester: { userId: 1, loginId: "minsu01", name: "민수" },
  provider: { userId, loginId: `u${userId}`, name },
  message: "",
  status,
  requestedAt: "2026-12-01T00:00:00+09:00",
  decidedAt: null,
  endedAt: null,
  sharedCategories: [],
});

/** 보낸 요청 목록(제공자 선택지는 이 중 APPROVED만). */
export function mockSentRequests(
  items: ShareRequest[] = [sentRequest(2, "지영"), sentRequest(3, "철수")],
) {
  server.use(http.get(`${API_BASE}/v1/share-requests`, () => HttpResponse.json({ items })));
}

/** SCR-04 와이어프레임 예시 데이터. */
export const LIST_FIXTURE: Schedule[] = [
  sched({
    scheduleId: 1,
    title: "월간 정산",
    categoryId: 7,
    categoryName: "업무",
    allDay: true,
    startDate: "2026-12-01",
    endDate: "2026-12-02",
    startTime: null as never,
    endTime: null as never,
    completed: true,
    progressStatus: "DONE",
  }),
  sched({
    scheduleId: 2,
    title: "치과 예약",
    categoryId: 1,
    categoryName: "기본",
    allDay: true,
    startDate: "2026-12-05",
    endDate: "2026-12-05",
    startTime: null as never,
    endTime: null as never,
    progressStatus: "OVERDUE",
  }),
  sched({
    scheduleId: 3,
    title: "팀 회의",
    categoryId: 7,
    categoryName: "업무",
    recurrence: { frequency: "WEEKLY", untilDate: null },
    progressStatus: "IN_PROGRESS",
  }),
  sched({
    scheduleId: 4,
    title: "주간 점검",
    categoryId: 0,
    categoryName: "",
    allDay: true,
    startDate: "2026-12-10",
    endDate: "2026-12-11",
    startTime: null as never,
    endTime: null as never,
    providerId: 2,
    providerName: "지영",
  }),
];
