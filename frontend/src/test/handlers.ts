import { http, HttpResponse } from "msw";
import { API_BASE, FRESH_TOKEN, USER, errorBody, tokenBody } from "./fixtures";

/** 기본: 비로그인 상태(RT 없음). 테스트가 server.use로 덮어쓴다. */
export const handlers = [
  http.post(`${API_BASE}/v1/auth/refresh`, () =>
    HttpResponse.json(errorBody("AUTH_REFRESH_INVALID"), { status: 401 }),
  ),
  http.post(`${API_BASE}/v1/auth/login`, () => HttpResponse.json(tokenBody())),
  http.post(`${API_BASE}/v1/auth/signup`, () => HttpResponse.json(tokenBody(), { status: 201 })),
  http.post(`${API_BASE}/v1/auth/logout`, () => new HttpResponse(null, { status: 204 })),
  http.get(`${API_BASE}/v1/me`, ({ request }) =>
    request.headers.get("authorization") === `Bearer ${FRESH_TOKEN}`
      ? HttpResponse.json(USER)
      : HttpResponse.json(errorBody("AUTH_TOKEN_INVALID"), { status: 401 }),
  ),
];
