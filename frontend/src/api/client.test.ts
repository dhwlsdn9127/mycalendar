import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { server } from "../test/server";
import { API_BASE, FRESH_TOKEN, errorBody, tokenBody } from "../test/fixtures";
import {
  ApiError,
  getAccessToken,
  onSessionExpired,
  refreshSession,
  request,
  setAccessToken,
} from "./client";

const url = (p: string) => `${API_BASE}${p}`;

/** AT가 FRESH_TOKEN일 때만 200인 보호 엔드포인트 + 재발급 호출 횟수 기록. */
function mockProtected(refresh: "ok" | "fail" = "ok") {
  const calls = { refresh: 0, data: 0, auth: [] as (string | null)[] };
  server.use(
    http.get(url("/v1/data"), ({ request: r }) => {
      calls.data++;
      calls.auth.push(r.headers.get("authorization"));
      return r.headers.get("authorization") === `Bearer ${FRESH_TOKEN}`
        ? HttpResponse.json({ ok: true })
        : HttpResponse.json(errorBody("AUTH_TOKEN_INVALID"), { status: 401 });
    }),
    http.post(url("/v1/auth/refresh"), async () => {
      calls.refresh++;
      await new Promise((r) => setTimeout(r, 20)); // 동시 요청이 겹치도록 지연
      return refresh === "ok"
        ? HttpResponse.json(tokenBody())
        : HttpResponse.json(errorBody("AUTH_REFRESH_INVALID"), { status: 401 });
    }),
  );
  return calls;
}

beforeEach(() => {
  setAccessToken(null);
  onSessionExpired(() => {});
});

describe("api/client: AT 보관", () => {
  it("AT는 localStorage·sessionStorage·document.cookie 어디에도 저장되지 않는다", async () => {
    mockProtected();
    setAccessToken("secret-at-value");
    expect(getAccessToken()).toBe("secret-at-value");
    await refreshSession(); // 재발급 후 새 AT도 메모리에만 있어야 한다
    expect(getAccessToken()).toBe(FRESH_TOKEN);

    for (const secret of ["secret-at-value", FRESH_TOKEN]) {
      expect(JSON.stringify({ ...localStorage })).not.toContain(secret);
      expect(JSON.stringify({ ...sessionStorage })).not.toContain(secret);
      expect(document.cookie).not.toContain(secret);
    }
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
    expect(document.cookie).toBe("");
  });

  it("요청에 Bearer 헤더를 붙인다", async () => {
    const calls = mockProtected();
    setAccessToken(FRESH_TOKEN);
    await expect(request("/v1/data")).resolves.toEqual({ ok: true });
    expect(calls.auth).toEqual([`Bearer ${FRESH_TOKEN}`]);
    expect(calls.refresh).toBe(0);
  });

  it("AT가 없으면 Authorization 헤더를 보내지 않는다", async () => {
    let header: string | null = "unset";
    server.use(
      http.get(url("/v1/open"), ({ request: r }) => {
        header = r.headers.get("authorization");
        return HttpResponse.json({});
      }),
    );
    await request("/v1/open");
    expect(header).toBeNull();
  });
});

describe("api/client: 401 재발급", () => {
  it("401이면 재발급 1회 후 재시도해 성공한다", async () => {
    const calls = mockProtected();
    setAccessToken("expired");
    await expect(request("/v1/data")).resolves.toEqual({ ok: true });
    expect(calls.refresh).toBe(1);
    expect(calls.data).toBe(2);
    expect(calls.auth).toEqual(["Bearer expired", `Bearer ${FRESH_TOKEN}`]);
  });

  it("재시도도 401이면 더 재발급하지 않고 실패한다(무한 루프 없음)", async () => {
    let data = 0;
    let refresh = 0;
    server.use(
      http.get(url("/v1/data"), () => {
        data++;
        return HttpResponse.json(errorBody("AUTH_TOKEN_INVALID"), { status: 401 });
      }),
      http.post(url("/v1/auth/refresh"), () => {
        refresh++;
        return HttpResponse.json(tokenBody());
      }),
    );
    setAccessToken("expired");
    await expect(request("/v1/data")).rejects.toMatchObject({ status: 401 });
    expect(refresh).toBe(1);
    expect(data).toBe(2);
  });

  it("AT가 무효인 상태의 동시 요청 3개는 재발급 요청 1번으로 모두 성공한다", async () => {
    const calls = mockProtected();
    setAccessToken("expired");
    const results = await Promise.all([
      request("/v1/data"),
      request("/v1/data"),
      request("/v1/data"),
    ]);
    expect(results).toEqual([{ ok: true }, { ok: true }, { ok: true }]);
    expect(calls.refresh).toBe(1);
  });

  it("재발급 실패 시 AT를 폐기하고 onSessionExpired를 호출하며 요청은 401로 실패한다", async () => {
    const calls = mockProtected("fail");
    const expired = vi.fn();
    onSessionExpired(expired);
    setAccessToken("expired");
    await expect(request("/v1/data")).rejects.toMatchObject({ status: 401 });
    expect(getAccessToken()).toBeNull();
    expect(expired).toHaveBeenCalledTimes(1);
    expect(calls.refresh).toBe(1);
  });

  it("동시 요청 3개가 재발급 실패해도 재발급은 1번이고 모두 실패로 끝난다", async () => {
    const calls = mockProtected("fail");
    const expired = vi.fn();
    onSessionExpired(expired);
    setAccessToken("expired");
    const r = await Promise.allSettled([
      request("/v1/data"),
      request("/v1/data"),
      request("/v1/data"),
    ]);
    expect(r.every((x) => x.status === "rejected")).toBe(true);
    expect(calls.refresh).toBe(1);
    expect(expired).toHaveBeenCalled(); // 호출 횟수는 계약이 아니다(리다이렉트는 멱등)
  });
});

describe("api/client: refreshSession", () => {
  it("시작 시 중복 호출(StrictMode)은 요청 1번으로 합쳐진다", async () => {
    const calls = mockProtected();
    await Promise.all([refreshSession(), refreshSession()]);
    expect(calls.refresh).toBe(1);
    expect(getAccessToken()).toBe(FRESH_TOKEN);
  });

  it("재발급 요청은 쿠키를 보내도록 credentials: include를 쓴다", async () => {
    const spy = vi.spyOn(globalThis, "fetch");
    mockProtected();
    await refreshSession();
    const call = spy.mock.calls.find(([u]) => String(u).includes("/v1/auth/refresh"));
    expect(call?.[1]?.credentials).toBe("include");
  });

  it("실패하면 AT가 없는 상태로 남는다", async () => {
    mockProtected("fail");
    await refreshSession().catch(() => undefined);
    expect(getAccessToken()).toBeNull();
  });
});

describe("api/client: 오류 파싱", () => {
  it("오류 본문의 code·fields를 ApiError로 파싱한다", async () => {
    server.use(
      http.post(url("/v1/x"), () =>
        HttpResponse.json(errorBody("VALIDATION_FAILED", { title: "TOO_LONG" }), { status: 400 }),
      ),
    );
    const err = await request("/v1/x", { method: "POST", body: { title: "a" } }).catch(
      (e: ApiError) => e,
    );
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({
      status: 400,
      code: "VALIDATION_FAILED",
      fields: { title: "TOO_LONG" },
    });
  });

  it("fields가 없는 오류는 fields가 비어 있다", async () => {
    server.use(
      http.get(url("/v1/x"), () => HttpResponse.json(errorBody("FORBIDDEN"), { status: 403 })),
    );
    const err = (await request("/v1/x").catch((e: unknown) => e)) as ApiError;
    expect(err).toMatchObject({ status: 403, code: "FORBIDDEN" });
    expect(err.fields).toBeUndefined();
  });

  it("JSON이 아닌 오류 응답도 status를 가진 ApiError가 된다", async () => {
    server.use(http.get(url("/v1/x"), () => new HttpResponse("Bad Gateway", { status: 502 })));
    const err = (await request("/v1/x").catch((e: unknown) => e)) as ApiError;
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(502);
  });

  it("query를 직렬화한다(배열은 반복 키, undefined는 생략)", async () => {
    let search = "";
    server.use(
      http.get(url("/v1/q"), ({ request: r }) => {
        search = new URL(r.url).search;
        return HttpResponse.json({});
      }),
    );
    await request("/v1/q", {
      query: { from: "2026-12-01", ids: [1, 2], skip: undefined, done: true },
    });
    expect(search).toBe("?from=2026-12-01&ids=1&ids=2&done=true");
  });

  it("auth:false 요청은 AT가 있어도 Bearer를 붙이지 않고 401에 재발급하지 않는다", async () => {
    let header: string | null = "unset";
    let refresh = 0;
    server.use(
      http.post(url("/v1/y"), ({ request: r }) => {
        header = r.headers.get("authorization");
        return HttpResponse.json(errorBody("AUTH_INVALID_CREDENTIALS"), { status: 401 });
      }),
      http.post(url("/v1/auth/refresh"), () => {
        refresh++;
        return HttpResponse.json(tokenBody());
      }),
    );
    setAccessToken(FRESH_TOKEN);
    await expect(request("/v1/y", { method: "POST", auth: false })).rejects.toMatchObject({
      code: "AUTH_INVALID_CREDENTIALS",
    });
    expect(header).toBeNull();
    expect(refresh).toBe(0);
  });

  it("204 응답은 오류 없이 끝난다", async () => {
    server.use(http.delete(url("/v1/x"), () => new HttpResponse(null, { status: 204 })));
    await expect(request("/v1/x", { method: "DELETE" })).resolves.toBeUndefined();
  });

  it("JSON 본문을 보낼 때 Content-Type을 application/json으로 둔다", async () => {
    let ct: string | null = null;
    let body: unknown;
    server.use(
      http.post(url("/v1/x"), async ({ request: r }) => {
        ct = r.headers.get("content-type");
        body = await r.json();
        return HttpResponse.json({});
      }),
    );
    await request("/v1/x", { method: "POST", body: { a: 1 } });
    expect(ct).toContain("application/json");
    expect(body).toEqual({ a: 1 });
  });

  it("네트워크 실패는 reject되고 세션 만료로 취급하지 않는다", async () => {
    const expired = vi.fn();
    onSessionExpired(expired);
    setAccessToken(FRESH_TOKEN);
    server.use(http.get(url("/v1/x"), () => HttpResponse.error()));
    await expect(request("/v1/x")).rejects.toMatchObject({ status: 0, code: "NETWORK_ERROR" });
    expect(expired).not.toHaveBeenCalled();
    expect(getAccessToken()).toBe(FRESH_TOKEN);
  });
});
