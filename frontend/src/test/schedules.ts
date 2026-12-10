import { http, HttpResponse } from "msw";
import type { Occurrence, Schedule } from "../api/types";
import { server } from "./server";
import { API_BASE, errorBody } from "./fixtures";

export const occ = (over: Partial<Occurrence> = {}): Occurrence => ({
  scheduleId: 1,
  title: "기본 일정",
  allDay: true,
  startDate: "2026-12-10",
  startTime: null as never,
  endDate: "2026-12-10",
  endTime: null as never,
  isRecurring: false,
  categoryId: 1,
  categoryName: "기본",
  progressStatus: "NOT_STARTED",
  providerId: null,
  providerName: null,
  ...over,
});

export const sched = (over: Partial<Schedule> = {}): Schedule => ({
  scheduleId: 1,
  title: "팀 회의",
  memo: null,
  categoryId: 1,
  categoryName: "기본",
  allDay: false,
  startDate: "2026-12-07",
  startTime: "10:00",
  endDate: "2026-12-07",
  endTime: "11:00",
  recurrence: null,
  completed: false,
  progressStatus: "NOT_STARTED",
  providerId: null,
  providerName: null,
  ...over,
});

export interface ApiFail {
  status: number;
  code: string;
  fields?: Record<string, string>;
}

/** 회차 조회 서버. 요청한 from/to를 기록한다. */
export function mockOccurrenceServer(items: Occurrence[] = [], fail?: () => ApiFail | undefined) {
  const state = { calls: [] as { from: string; to: string }[], items };
  server.use(
    http.get(`${API_BASE}/v1/calendar/occurrences`, ({ request }) => {
      const q = new URL(request.url).searchParams;
      state.calls.push({ from: q.get("from")!, to: q.get("to")! });
      const f = fail?.();
      if (f) return HttpResponse.json(errorBody(f.code, f.fields as never), { status: f.status });
      return HttpResponse.json({ items: state.items });
    }),
  );
  return state;
}

/** 일정 등록·수정 서버. 받은 본문을 기록한다. */
export function mockScheduleWriteServer(opts: { fail?: ApiFail } = {}) {
  const state = {
    created: [] as Record<string, unknown>[],
    updated: [] as { id: number; body: Record<string, unknown> }[],
    fail: opts.fail,
  };
  server.use(
    http.post(`${API_BASE}/v1/schedules`, async ({ request }) => {
      state.created.push((await request.json()) as Record<string, unknown>);
      const f = state.fail;
      if (f) return HttpResponse.json(errorBody(f.code, f.fields as never), { status: f.status });
      return HttpResponse.json(sched({ scheduleId: 99 }), { status: 201 });
    }),
    http.patch(`${API_BASE}/v1/schedules/:id`, async ({ request, params }) => {
      state.updated.push({
        id: Number(params.id),
        body: (await request.json()) as Record<string, unknown>,
      });
      const f = state.fail;
      if (f) return HttpResponse.json(errorBody(f.code, f.fields as never), { status: f.status });
      return HttpResponse.json(sched({ scheduleId: Number(params.id) }));
    }),
  );
  return state;
}
