import { http, HttpResponse } from "msw";
import type { Schedule, ShareRequest } from "../api/types";
import { API_BASE, errorBody } from "./fixtures";
import { server } from "./server";
import { sched } from "./schedules";

/** 일정 상세·완료·삭제 서버. gate를 주면 완료 PUT이 release 전까지 대기한다. */
export function mockDetailServer(
  initial: Schedule = sched(),
  opts: { getFail?: number; putFail?: boolean; deleteFail?: boolean; gate?: Promise<void> } = {},
) {
  const state = { current: initial, gets: 0, puts: [] as boolean[], deletes: 0 };
  server.use(
    http.get(`${API_BASE}/v1/schedules/:id`, () => {
      state.gets++;
      if (opts.getFail)
        return HttpResponse.json(
          errorBody(opts.getFail === 404 ? "SCHEDULE_NOT_FOUND" : "FORBIDDEN"),
          {
            status: opts.getFail,
          },
        );
      return HttpResponse.json(state.current);
    }),
    http.put(`${API_BASE}/v1/schedules/:id/completion`, async ({ request }) => {
      const { completed } = (await request.json()) as { completed: boolean };
      state.puts.push(completed);
      await opts.gate;
      if (opts.putFail) return HttpResponse.json(errorBody("INTERNAL_ERROR"), { status: 500 });
      state.current = {
        ...state.current,
        completed,
        progressStatus: completed ? "DONE" : "IN_PROGRESS",
      };
      return HttpResponse.json(state.current);
    }),
    http.delete(`${API_BASE}/v1/schedules/:id`, () => {
      state.deletes++;
      if (opts.deleteFail) return HttpResponse.json(errorBody("INTERNAL_ERROR"), { status: 500 });
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return state;
}

export const sentRequest = (
  providerId: number,
  name: string,
  status: ShareRequest["status"] = "APPROVED",
): ShareRequest => ({
  shareRequestId: providerId * 10,
  requester: { userId: 1, loginId: "minsu01", name: "민수" },
  provider: { userId: providerId, loginId: `p${providerId}`, name },
  message: "공유 부탁",
  status,
  requestedAt: "2026-12-01T09:00:00+09:00",
  decidedAt: null,
  endedAt: null,
  sharedCategories: [],
});

/** 공유 요청 목록 서버: 보낸 요청은 sent, 받은 요청은 항상 빈 목록. 호출 수를 기록한다. */
export function mockShareRequestServer(sent: ShareRequest[] = []) {
  const state = { sentCalls: 0 };
  server.use(
    http.get(`${API_BASE}/v1/share-requests`, ({ request }) => {
      const box = new URL(request.url).searchParams.get("box");
      if (box === "sent") state.sentCalls++;
      return HttpResponse.json({ items: box === "sent" ? sent : [] });
    }),
  );
  return state;
}
