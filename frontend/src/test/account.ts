import { http, HttpResponse, delay } from "msw";
import { API_BASE, errorBody } from "./fixtures";
import { server } from "./server";
import { mockLoggedInServer } from "./session";
import { mockShareServer } from "./shareRequests";

/** 로그인 상태 서버 + DELETE /v1/me. 성공하면 서버 세션이 끝나 이후 재발급이 401이 된다(SC-21 2). */
export function mockAccountServer(
  opts: { fail?: { status: number; code: string }; delayMs?: number } = {},
) {
  const session = mockLoggedInServer();
  mockShareServer({}); // Layout 내비 배지가 부르는 목록
  const state = { deletes: 0, auth: [] as (string | null)[] };
  server.use(
    http.delete(`${API_BASE}/v1/me`, async ({ request }) => {
      state.deletes++;
      state.auth.push(request.headers.get("authorization"));
      if (opts.delayMs) await delay(opts.delayMs);
      if (opts.fail) {
        return HttpResponse.json(errorBody(opts.fail.code), { status: opts.fail.status });
      }
      session.loggedIn = false;
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return { session, state };
}
