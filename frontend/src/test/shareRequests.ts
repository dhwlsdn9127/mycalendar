import { http, HttpResponse } from "msw";
import type { ShareRequest, ShareRequestStatus } from "../api/types";
import { server } from "./server";
import { API_BASE, USER, errorBody } from "./fixtures";

export const ME = { userId: USER.userId, loginId: USER.loginId, name: USER.name };
export const OTHER = { userId: 2, loginId: "jiyoung", name: "지영" };
export const OTHER2 = { userId: 3, loginId: "hyunwoo", name: "현우" };

let seq = 100;
/** 기본값은 '내가 제공자, 상대가 요청자'(받은 요청). */
export const shareReq = (over: Partial<ShareRequest> = {}): ShareRequest => ({
  shareRequestId: ++seq,
  requester: OTHER,
  provider: ME,
  message: "일정을 보고 싶습니다",
  status: "REQUESTED",
  requestedAt: "2026-12-08T09:00:00+09:00",
  decidedAt: null,
  endedAt: null,
  sharedCategories: [],
  ...over,
});
export const received = (status: ShareRequestStatus, over: Partial<ShareRequest> = {}) =>
  shareReq({ status, ...over });
export const sent = (status: ShareRequestStatus, over: Partial<ShareRequest> = {}) =>
  shareReq({ status, requester: ME, provider: OTHER, ...over });

export const ALL_ACTIONS = ["승인", "거절", "공유 중지", "구독 해제", "요청 취소", "카테고리 변경"];

type Fail = { status: number; code: string; fields?: Record<string, string> };

/** 상태를 가진 공유 요청 서버. 전이는 목록 상태를 실제로 바꾸고 호출을 기록한다. */
export function mockShareServer(
  init: { received?: ShareRequest[]; sent?: ShareRequest[] } = {},
  opts: { postError?: Fail; transitionError?: Fail; listError?: boolean } = {},
) {
  const state = {
    received: [...(init.received ?? [])],
    sent: [...(init.sent ?? [])],
    posted: [] as { providerLoginId: string; message: string }[],
    calls: [] as string[],
    listCalls: { received: 0, sent: 0 },
    listError: !!opts.listError,
  };
  const fail = (f: Fail) => HttpResponse.json(errorBody(f.code, f.fields), { status: f.status });
  const next: Record<string, ShareRequestStatus> = {
    reject: "REJECTED",
    cancel: "CANCELED",
    stop: "STOPPED",
    unsubscribe: "UNSUBSCRIBED",
  };
  server.use(
    http.get(`${API_BASE}/v1/share-requests`, ({ request }) => {
      const box = new URL(request.url).searchParams.get("box") as "received" | "sent";
      state.listCalls[box]++;
      if (state.listError) return HttpResponse.json(errorBody("INTERNAL_ERROR"), { status: 500 });
      return HttpResponse.json({ items: state[box] });
    }),
    http.post(`${API_BASE}/v1/share-requests`, async ({ request }) => {
      const body = (await request.json()) as { providerLoginId: string; message: string };
      state.posted.push(body);
      if (opts.postError) return fail(opts.postError);
      const created = sent("REQUESTED", {
        provider: { userId: 9, loginId: body.providerLoginId, name: body.providerLoginId },
        message: body.message,
      });
      state.sent = [created, ...state.sent];
      return HttpResponse.json(created, { status: 201 });
    }),
    http.post(`${API_BASE}/v1/share-requests/:id/:verb`, ({ params }) => {
      const verb = String(params.verb);
      state.calls.push(`${verb}:${params.id}`);
      if (opts.transitionError) return fail(opts.transitionError);
      const target = next[verb];
      for (const box of ["received", "sent"] as const)
        state[box] = state[box].map((r) =>
          String(r.shareRequestId) === params.id ? { ...r, status: target } : r,
        );
      return HttpResponse.json({ ok: true });
    }),
  );
  return state;
}
