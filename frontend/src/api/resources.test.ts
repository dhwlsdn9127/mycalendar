import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { createQueryClient } from "../queryClient";
import { API_BASE } from "../test/fixtures";
import { server } from "../test/server";
import { ApiError, setAccessToken } from "./client";
import * as categories from "./categories";
import { queryKeys } from "./queryKeys";
import * as schedules from "./schedules";
import * as shares from "./shareRequests";
import * as auth from "./auth";

type Seen = { method: string; path: string; search: string; body: unknown };

/** 모든 /v1 요청을 기록하고 지정한 본문을 돌려준다. */
function capture(reply: unknown = {}) {
  const seen: Seen[] = [];
  server.use(
    http.all(`${API_BASE}/v1/*`, async ({ request }) => {
      const u = new URL(request.url);
      const text = await request.text();
      seen.push({
        method: request.method,
        path: u.pathname,
        search: u.search,
        body: text ? JSON.parse(text) : undefined,
      });
      return HttpResponse.json(reply as object);
    }),
  );
  return seen;
}

describe("api 함수: 경로·메서드·본문 (swagger 기준)", () => {
  it("categories", async () => {
    const seen = capture({ items: [] });
    setAccessToken("t");
    await expect(categories.listCategories()).resolves.toEqual([]);
    await categories.createCategory("업무");
    await categories.updateCategory(3, "개인");
    await categories.deleteCategory(3);
    expect(seen.map((s) => [s.method, s.path, s.body])).toEqual([
      ["GET", "/v1/categories", undefined],
      ["POST", "/v1/categories", { name: "업무" }],
      ["PATCH", "/v1/categories/3", { name: "개인" }],
      ["DELETE", "/v1/categories/3", undefined],
    ]);
  });

  it("schedules", async () => {
    const seen = capture({ items: [] });
    setAccessToken("t");
    await expect(schedules.listSchedules({ status: "DONE" } as never)).resolves.toEqual([]);
    await schedules.getSchedule(5);
    await schedules.createSchedule({ title: "a" } as never);
    await schedules.updateSchedule(5, { title: "b" } as never);
    await schedules.setScheduleCompletion(5, true);
    await schedules.deleteSchedule(5);
    await expect(schedules.listOccurrences("2026-12-01", "2026-12-31")).resolves.toEqual([]);
    expect(seen.map((s) => `${s.method} ${s.path}${s.search}`)).toEqual([
      "GET /v1/schedules?status=DONE",
      "GET /v1/schedules/5",
      "POST /v1/schedules",
      "PATCH /v1/schedules/5",
      "PUT /v1/schedules/5/completion",
      "DELETE /v1/schedules/5",
      "GET /v1/calendar/occurrences?from=2026-12-01&to=2026-12-31",
    ]);
    expect(seen[4]!.body).toEqual({ completed: true });
  });

  it("shareRequests", async () => {
    const seen = capture({ items: [] });
    setAccessToken("t");
    await expect(shares.listShareRequests("received" as never)).resolves.toEqual([]);
    await shares.createShareRequest({ targetLoginId: "x", message: "m" } as never);
    await shares.approveShareRequest(7, [1, 2]);
    await shares.rejectShareRequest(7);
    await shares.cancelShareRequest(7);
    await shares.stopSharing(7);
    await shares.unsubscribe(7);
    await shares.replaceSharedCategories(7, [1]);
    expect(seen.map((s) => `${s.method} ${s.path}${s.search}`)).toEqual([
      "GET /v1/share-requests?box=received",
      "POST /v1/share-requests",
      "POST /v1/share-requests/7/approve",
      "POST /v1/share-requests/7/reject",
      "POST /v1/share-requests/7/cancel",
      "POST /v1/share-requests/7/stop",
      "POST /v1/share-requests/7/unsubscribe",
      "PUT /v1/share-requests/7/categories",
    ]);
    expect(seen[2]!.body).toEqual({ categoryIds: [1, 2] });
  });

  it("auth.logout은 호출이 실패해도 AT를 버린다", async () => {
    server.use(http.post(`${API_BASE}/v1/auth/logout`, () => HttpResponse.error()));
    setAccessToken("t");
    await expect(auth.logout()).rejects.toBeInstanceOf(ApiError);
    const { getAccessToken } = await import("./client");
    expect(getAccessToken()).toBeNull();
  });
});

describe("queryKeys / queryClient", () => {
  it("키는 파라미터를 포함해 구분된다", () => {
    expect(queryKeys.categories()).toEqual(["categories"]);
    expect(queryKeys.schedules({ a: 1 } as never)).toEqual(["schedules", { a: 1 }]);
    expect(queryKeys.occurrences("2026-12-01", "2026-12-31")).toEqual([
      "occurrences",
      "2026-12-01",
      "2026-12-31",
    ]);
    expect(queryKeys.shareRequests("sent" as never)).toEqual(["shareRequests", "sent"]);
  });

  it("4xx는 재시도하지 않고 네트워크·5xx는 1회만 재시도한다", () => {
    const retry = createQueryClient().getDefaultOptions().queries!.retry as (
      c: number,
      e: unknown,
    ) => boolean;
    expect(retry(0, new ApiError(404, "SCHEDULE_NOT_FOUND"))).toBe(false);
    expect(retry(0, new ApiError(500, "INTERNAL_ERROR"))).toBe(true);
    expect(retry(0, new ApiError(0, "NETWORK_ERROR"))).toBe(true);
    expect(retry(1, new ApiError(500, "INTERNAL_ERROR"))).toBe(false);
  });
});
