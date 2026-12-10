import { http, HttpResponse } from "msw";
import { server } from "./server";
import { API_BASE, FRESH_TOKEN, errorBody, tokenBody } from "./fixtures";

/** 세션이 살아 있는 서버(RT 쿠키 보유)를 흉내낸다. logout 호출 후엔 재발급이 401이 된다. */
export function mockLoggedInServer() {
  const state = { loggedIn: true, refresh: 0, logout: 0 };
  server.use(
    http.post(`${API_BASE}/v1/auth/refresh`, () => {
      state.refresh++;
      return state.loggedIn
        ? HttpResponse.json(tokenBody(FRESH_TOKEN))
        : HttpResponse.json(errorBody("AUTH_REFRESH_INVALID"), { status: 401 });
    }),
    http.post(`${API_BASE}/v1/auth/logout`, () => {
      state.logout++;
      state.loggedIn = false;
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return state;
}
