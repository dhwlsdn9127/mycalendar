// 회원 탈퇴 API (BE-14, SC-21, Q-23, PR-51).
import assert from "node:assert/strict";
import { after, beforeEach, describe, test } from "node:test";
import request from "supertest";
import { app } from "../../src/app.ts";
import { config } from "../../src/config.ts";
import {
  insertCategory,
  insertShareCategory,
  insertShareRequest,
  pool,
  refreshTokenFrom,
  resetDb,
  signup,
} from "../helpers.ts";

beforeEach(resetDb);
after(() => pool.end());

type Body = Record<string, unknown>;

const auth = (r: request.Test, token: string) =>
  r.set("Authorization", `Bearer ${token}`);
const withdraw = (token: string) => auth(request(app).delete("/v1/me"), token);
const getMe = (token: string) => auth(request(app).get("/v1/me"), token);
const refresh = (rt: string) =>
  request(app)
    .post("/v1/auth/refresh")
    .set("Origin", config.APP_ORIGIN)
    .set("Cookie", `refresh_token=${rt}`);
const create = async (token: string, body: Body): Promise<number> => {
  const res = await auth(request(app).post("/v1/schedules"), token).send(body);
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.scheduleId;
};
const day = (title: string, categoryId?: number): Body => ({
  title,
  allDay: true,
  startDate: "2026-12-10",
  endDate: "2026-12-10",
  ...(categoryId === undefined ? {} : { categoryId }),
});
const requestShare = (token: string, providerLoginId: string) =>
  auth(request(app).post("/v1/share-requests"), token).send({
    providerLoginId,
    message: "요청",
  });
const listSchedules = async (token: string) => {
  const res = await auth(request(app).get("/v1/schedules"), token);
  assert.equal(res.status, 200);
  return res.body.items as { title: string; providerId: number | null }[];
};
const occurrences = async (token: string) => {
  const res = await auth(
    request(app).get("/v1/calendar/occurrences?from=2026-12-01&to=2026-12-31"),
    token,
  );
  assert.equal(res.status, 200);
  return res.body.items as { title: string; providerId: number | null }[];
};
const received = async (token: string) => {
  const res = await auth(
    request(app).get("/v1/share-requests?box=received"),
    token,
  );
  assert.equal(res.status, 200);
  return res.body.items as { requester: { loginId: string } }[];
};
const assertError = (res: request.Response, status: number, code: string) => {
  assert.equal(res.status, status, JSON.stringify(res.body));
  assert.equal(res.body.error.code, code);
};
const count = async (sql: string, params: unknown[]) =>
  (await pool.query(sql, params)).rows.length;

// 행 수 스냅샷: 특정 사용자와 무관하게 남아야 하는 데이터 대조용
const tableCounts = async () =>
  (
    await pool.query(`SELECT
      (SELECT count(*) FROM users) AS users,
      (SELECT count(*) FROM schedules) AS schedules,
      (SELECT count(*) FROM categories) AS categories,
      (SELECT count(*) FROM share_requests) AS share_requests,
      (SELECT count(*) FROM share_request_categories) AS share_request_categories,
      (SELECT count(*) FROM refresh_tokens) AS refresh_tokens`)
  ).rows[0];

// SC-21: B가 탈퇴하는 상황. A→B 공유(승인, '업무'), B→C 요청, 대조용 A→C 요청.
async function setup() {
  const a = await signup("alice");
  const b = await signup("bobby");
  const c = await signup("carol");
  const login = await request(app)
    .post("/v1/auth/login")
    .send({ loginId: "bobby", password: "password123" });
  assert.equal(login.status, 200);
  const bRt2 = refreshTokenFrom(login);
  const work = await insertCategory(b.userId, "업무");
  await create(b.accessToken, day("B 기본"));
  await create(b.accessToken, day("B 업무", work));
  await insertShareCategory(
    await insertShareRequest(a.userId, b.userId, "APPROVED"),
    work,
    b.userId,
  );
  assert.equal((await requestShare(b.accessToken, "carol")).status, 201);
  assert.equal((await requestShare(a.accessToken, "carol")).status, 201);
  await create(a.accessToken, day("A 일정"));
  // 사전 확인
  assert.ok(
    (await listSchedules(a.accessToken)).some((i) => i.providerId === b.userId),
  );
  assert.ok(
    (await occurrences(a.accessToken)).some((i) => i.providerId === b.userId),
  );
  assert.ok(
    (await received(c.accessToken)).some(
      (r) => r.requester.loginId === "bobby",
    ),
  );
  return { a, b, c, bRt2, work };
}

describe("DELETE /v1/me", () => {
  test("M1 토큰 없음 → 401 AUTH_TOKEN_INVALID", async () => {
    assertError(await request(app).delete("/v1/me"), 401, "AUTH_TOKEN_INVALID");
  });

  test("M2 204 빈 본문, RT 쿠키 삭제(Max-Age=0)", async () => {
    const x = await setup();
    const res = await withdraw(x.b.accessToken);
    assert.equal(res.status, 204);
    assert.equal(res.text, "");
    const cookie = ([res.headers["set-cookie"] ?? []].flat() as string[]).find(
      (c) => c.startsWith("refresh_token="),
    );
    assert.ok(cookie, "refresh_token 쿠키를 지워야 한다");
    const attrs = cookie.split("; ");
    assert.equal(attrs[0], "refresh_token=");
    for (const a of [
      "Max-Age=0",
      "Path=/v1/auth/refresh",
      "HttpOnly",
      "Secure",
      "SameSite=Lax",
    ])
      assert.ok(attrs.includes(a), `${a} 없음: ${cookie}`);
  });

  test("M3 상대방(A)의 목록·캘린더에서 B 일정이 사라지고 A 일정은 유지", async () => {
    const x = await setup();
    assert.equal((await withdraw(x.b.accessToken)).status, 204);
    for (const got of [
      await listSchedules(x.a.accessToken),
      await occurrences(x.a.accessToken),
    ]) {
      assert.deepEqual(
        got.map((i) => i.title),
        ["A 일정"],
      );
      assert.ok(got.every((i) => i.providerId !== x.b.userId));
    }
  });

  test("M4 C의 받은 요청에서 B의 요청이 사라지고 A→C 요청은 유지", async () => {
    const x = await setup();
    assert.equal((await withdraw(x.b.accessToken)).status, 204);
    assert.deepEqual(
      (await received(x.c.accessToken)).map((r) => r.requester.loginId),
      ["alice"],
    );
  });

  test("M5 B 관련 행은 모두 삭제, A·C 행은 유지", async () => {
    const x = await setup();
    const before = await tableCounts();
    const bRows = {
      users: await count("SELECT 1 FROM users WHERE user_id = $1", [
        x.b.userId,
      ]),
      schedules: await count("SELECT 1 FROM schedules WHERE owner_id = $1", [
        x.b.userId,
      ]),
      categories: await count("SELECT 1 FROM categories WHERE owner_id = $1", [
        x.b.userId,
      ]),
      shareRequests: await count(
        "SELECT 1 FROM share_requests WHERE requester_id = $1 OR provider_id = $1",
        [x.b.userId],
      ),
      shareCategories: await count(
        `SELECT 1 FROM share_request_categories
         WHERE provider_id = $1 OR share_request_id IN
           (SELECT share_request_id FROM share_requests WHERE requester_id = $1 OR provider_id = $1)`,
        [x.b.userId],
      ),
      refreshTokens: await count(
        "SELECT 1 FROM refresh_tokens WHERE user_id = $1",
        [x.b.userId],
      ),
    };
    assert.ok(
      Object.values(bRows).every((n) => n > 0),
      JSON.stringify(bRows),
    );
    assert.equal(bRows.refreshTokens, 2);

    assert.equal((await withdraw(x.b.accessToken)).status, 204);

    const after = await tableCounts();
    assert.equal(
      await count("SELECT 1 FROM users WHERE user_id = $1", [x.b.userId]),
      0,
    );
    assert.equal(
      await count("SELECT 1 FROM schedules WHERE owner_id = $1", [x.b.userId]),
      0,
    );
    assert.equal(
      await count("SELECT 1 FROM categories WHERE owner_id = $1", [x.b.userId]),
      0,
    );
    assert.equal(
      await count(
        "SELECT 1 FROM share_requests WHERE requester_id = $1 OR provider_id = $1",
        [x.b.userId],
      ),
      0,
    );
    assert.equal(
      await count(
        "SELECT 1 FROM share_request_categories WHERE provider_id = $1",
        [x.b.userId],
      ),
      0,
    );
    assert.equal(
      await count("SELECT 1 FROM refresh_tokens WHERE user_id = $1", [
        x.b.userId,
      ]),
      0,
    );
    // 전체 행 수 감소분은 B 몫과 정확히 일치: A·C 데이터는 그대로다.
    assert.equal(Number(before.users) - Number(after.users), bRows.users);
    assert.equal(
      Number(before.schedules) - Number(after.schedules),
      bRows.schedules,
    );
    assert.equal(
      Number(before.categories) - Number(after.categories),
      bRows.categories,
    );
    assert.equal(
      Number(before.share_requests) - Number(after.share_requests),
      bRows.shareRequests,
    );
    assert.equal(
      Number(before.share_request_categories) -
        Number(after.share_request_categories),
      bRows.shareCategories,
    );
    assert.equal(
      Number(before.refresh_tokens) - Number(after.refresh_tokens),
      bRows.refreshTokens,
    );
  });

  test("M6 모든 세션의 RT가 무효 → 401 AUTH_REFRESH_INVALID", async () => {
    const x = await setup();
    assert.equal((await withdraw(x.b.accessToken)).status, 204);
    for (const rt of [x.b.refreshToken, x.bRt2])
      assertError(await refresh(rt), 401, "AUTH_REFRESH_INVALID");
  });

  test("M7 탈퇴 전 AT로는 GET /me·DELETE /me 모두 401 AUTH_TOKEN_INVALID", async () => {
    const x = await setup();
    assert.equal((await withdraw(x.b.accessToken)).status, 204);
    assertError(await getMe(x.b.accessToken), 401, "AUTH_TOKEN_INVALID");
    assertError(await withdraw(x.b.accessToken), 401, "AUTH_TOKEN_INVALID");
  });

  test("M8 같은 loginId로 재가입 → 새 사용자, 이전 공유·일정은 승계되지 않음", async () => {
    const x = await setup();
    assert.equal((await withdraw(x.b.accessToken)).status, 204);
    const again = await request(app)
      .post("/v1/auth/signup")
      .send({ loginId: "bobby", password: "password123", name: "bobby" });
    assert.equal(again.status, 201);
    const token: string = again.body.accessToken;
    const me = await getMe(token);
    assert.equal(me.status, 200);
    assert.notEqual(me.body.userId, x.b.userId);
    assert.deepEqual(await listSchedules(token), []);
    await create(token, day("새 B 일정"));
    assert.deepEqual(
      (await listSchedules(x.a.accessToken)).map((i) => i.title),
      ["A 일정"],
    );
  });
});
