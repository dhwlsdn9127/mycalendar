// 캘린더 회차 조회 API (BE-10, SC-05, Q-20).
import assert from "node:assert/strict";
import { after, beforeEach, describe, test } from "node:test";
import request from "supertest";
import { app } from "../../src/app.ts";
import {
  insertCategory,
  insertShareCategory,
  insertShareRequest,
  pool,
  resetDb,
  signup,
} from "../helpers.ts";

beforeEach(resetDb);
after(() => pool.end());

type Body = Record<string, unknown>;
type Occ = Body & { scheduleId: number; title: string; startDate: string };

const auth = (r: request.Test, token: string) =>
  r.set("Authorization", `Bearer ${token}`);
const occ = (token: string, from: string, to: string) =>
  auth(
    request(app).get(`/v1/calendar/occurrences?from=${from}&to=${to}`),
    token,
  );
const create = async (token: string, body: Body): Promise<number> => {
  const res = await auth(request(app).post("/v1/schedules"), token).send(body);
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.scheduleId;
};

const day = (title: string, startDate: string, endDate = startDate): Body => ({
  title,
  allDay: true,
  startDate,
  endDate,
});
const timed = (
  title: string,
  startDate: string,
  startTime: string,
  endDate: string,
  endTime: string,
): Body => ({
  title,
  allDay: false,
  startDate,
  startTime,
  endDate,
  endTime,
});
const rule = (frequency: string, untilDate: string | null = null) => ({
  recurrence: { frequency, untilDate },
});

const items = (res: request.Response): Occ[] => {
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body.items;
};
const starts = (res: request.Response) => items(res).map((i) => i.startDate);
const assertFields = (res: request.Response, fields: object) => {
  assert.equal(res.status, 400, JSON.stringify(res.body));
  assert.equal(res.body.error.code, "VALIDATION_FAILED");
  assert.deepEqual(res.body.error.fields, fields);
};

// SC-05 팀 회의: 2026-12-07(월) 10:00~11:00 매주 무한 반복.
const teamMeeting = (): Body => ({
  ...timed("팀 회의", "2026-12-07", "10:00", "2026-12-07", "11:00"),
  ...rule("WEEKLY"),
});

describe("GET /v1/calendar/occurrences", () => {
  test("C1 토큰 없음 → 401", async () => {
    const res = await request(app).get(
      "/v1/calendar/occurrences?from=2026-12-01&to=2026-12-31",
    );
    assert.equal(res.status, 401);
    assert.equal(res.body.error.code, "AUTH_TOKEN_INVALID");
  });

  test("C2 기간 62일(윤년 포함)·from=to는 허용", async () => {
    const a = await signup("alice");
    for (const [from, to] of [
      ["2026-12-01", "2027-01-31"],
      ["2028-01-01", "2028-03-02"],
      ["2026-12-10", "2026-12-10"],
    ])
      assert.equal((await occ(a.accessToken, from, to)).status, 200);
  });

  test("C3 기간 63일 → 400 fields.to TOO_LONG", async () => {
    const a = await signup("alice");
    for (const [from, to] of [
      ["2026-12-01", "2027-02-01"],
      ["2027-01-01", "2027-03-04"],
    ])
      assertFields(await occ(a.accessToken, from, to), { to: "TOO_LONG" });
  });

  test("C4 from > to → 400 fields.to END_BEFORE_START", async () => {
    const a = await signup("alice");
    assertFields(await occ(a.accessToken, "2026-12-16", "2026-12-10"), {
      to: "END_BEFORE_START",
    });
  });

  test("C5 from·to 누락 REQUIRED, 형식·없는 날짜 INVALID_FORMAT", async () => {
    const a = await signup("alice");
    const t = a.accessToken;
    const get = (q: string) =>
      auth(request(app).get(`/v1/calendar/occurrences?${q}`), t);
    assertFields(await get(""), { from: "REQUIRED", to: "REQUIRED" });
    assertFields(await get("from=2026-12-01"), { to: "REQUIRED" });
    assertFields(await get("to=2026-12-01"), { from: "REQUIRED" });
    assertFields(await occ(t, "2026-12-1", "2026-12-31"), {
      from: "INVALID_FORMAT",
    });
    assertFields(await occ(t, "2026-12-01", "2026-02-30"), {
      to: "INVALID_FORMAT",
    });
  });

  test("C6 SC-05 팀 회의 12월 → 12/07·14·21·28, 10:00~11:00, 같은 scheduleId", async () => {
    const a = await signup("alice");
    const id = await create(a.accessToken, teamMeeting());
    const res = await occ(a.accessToken, "2026-12-01", "2026-12-31");
    assert.deepEqual(starts(res), [
      "2026-12-07",
      "2026-12-14",
      "2026-12-21",
      "2026-12-28",
    ]);
    for (const o of items(res)) {
      assert.equal(o.scheduleId, id);
      assert.equal(o.title, "팀 회의");
      assert.equal(o.startTime, "10:00");
      assert.equal(o.endDate, o.startDate);
      assert.equal(o.endTime, "11:00");
      assert.equal(o.isRecurring, true);
    }
  });

  test("C7 팀 회의 1월 → 01/04·11·18·25", async () => {
    const a = await signup("alice");
    await create(a.accessToken, teamMeeting());
    assert.deepEqual(
      starts(await occ(a.accessToken, "2027-01-01", "2027-01-31")),
      ["2027-01-04", "2027-01-11", "2027-01-18", "2027-01-25"],
    );
  });

  test("C8 같은 일정은 GET /schedules에서 1건", async () => {
    const a = await signup("alice");
    await create(a.accessToken, teamMeeting());
    const res = await auth(request(app).get("/v1/schedules"), a.accessToken);
    assert.equal(res.status, 200);
    assert.equal(res.body.items.length, 1);
  });

  test("C9 untilDate 2026-12-31 → 12월 4회, 1월 없음", async () => {
    const a = await signup("alice");
    await create(a.accessToken, {
      ...timed("팀 회의", "2026-12-07", "10:00", "2026-12-07", "11:00"),
      ...rule("WEEKLY", "2026-12-31"),
    });
    assert.equal(
      (await occ(a.accessToken, "2026-12-01", "2026-12-31")).body.items.length,
      4,
    );
    assert.deepEqual(
      items(await occ(a.accessToken, "2027-01-01", "2027-01-31")),
      [],
    );
  });

  test("C10 Q-20 매월 31일은 31일 없는 달을 건너뜀", async () => {
    const a = await signup("alice");
    await create(a.accessToken, {
      ...day("말일", "2026-12-31"),
      ...rule("MONTHLY"),
    });
    assert.deepEqual(
      starts(await occ(a.accessToken, "2027-01-01", "2027-03-03")),
      ["2027-01-31"],
    );
    assert.deepEqual(
      starts(await occ(a.accessToken, "2027-03-01", "2027-04-30")),
      ["2027-03-31"],
    );
  });

  test("C11 진행 상태는 일정 단위: 전 회차 IN_PROGRESS, 완료하면 전 회차 DONE", async () => {
    const a = await signup("alice");
    const id = await create(a.accessToken, {
      ...day("주간", "2026-01-05"),
      ...rule("WEEKLY", "2099-12-31"),
    });
    const range = ["2030-01-01", "2030-01-31"] as const;
    const before = await occ(a.accessToken, ...range);
    assert.deepEqual(starts(before), [
      "2030-01-07",
      "2030-01-14",
      "2030-01-21",
      "2030-01-28",
    ]);
    assert.ok(items(before).every((o) => o.progressStatus === "IN_PROGRESS"));
    const done = await auth(
      request(app).put(`/v1/schedules/${id}/completion`),
      a.accessToken,
    ).send({ completed: true });
    assert.equal(done.status, 200);
    const after = await occ(a.accessToken, ...range);
    assert.equal(items(after).length, 4);
    assert.ok(items(after).every((o) => o.progressStatus === "DONE"));
  });

  test("C12 Occurrence 13필드, 비반복은 isRecurring false 1회", async () => {
    const a = await signup("alice");
    const id = await create(a.accessToken, {
      ...day("단발", "2026-12-10"),
      memo: "메모",
    });
    const res = await occ(a.accessToken, "2026-12-01", "2026-12-31");
    assert.equal(items(res).length, 1);
    assert.deepEqual(Object.keys(items(res)[0]).sort(), [
      "allDay",
      "categoryId",
      "categoryName",
      "endDate",
      "endTime",
      "isRecurring",
      "progressStatus",
      "providerId",
      "providerName",
      "scheduleId",
      "startDate",
      "startTime",
      "title",
    ]);
    const o = items(res)[0];
    assert.equal(o.scheduleId, id);
    assert.equal(o.isRecurring, false);
    assert.equal(o.allDay, true);
    assert.equal(o.startTime, null);
    assert.equal(o.endTime, null);
    assert.equal(o.categoryName, "기본");
    assert.equal(o.providerId, null);
    assert.equal(o.providerName, null);
  });

  test("C13 공유 '업무' 회차는 제공자 포함, '개인'·무관한 사용자는 없음", async () => {
    const a = await signup("alice");
    const b = await signup("bobby");
    const d = await signup("daniel");
    const work = await insertCategory(b.userId, "업무");
    const priv = await insertCategory(b.userId, "개인");
    await insertShareCategory(
      await insertShareRequest(a.userId, b.userId, "APPROVED"),
      work,
      b.userId,
    );
    await create(b.accessToken, {
      ...day("공유", "2026-12-10"),
      categoryId: work,
    });
    await create(b.accessToken, {
      ...day("비공개", "2026-12-10"),
      categoryId: priv,
    });
    await create(d.accessToken, day("남", "2026-12-10"));
    const res = await occ(a.accessToken, "2026-12-01", "2026-12-31");
    assert.equal(items(res).length, 1);
    assert.equal(items(res)[0].title, "공유");
    assert.equal(items(res)[0].categoryName, "업무");
    assert.equal(items(res)[0].providerId, b.userId);
    assert.equal(items(res)[0].providerName, "bobby");
  });

  test("C14 회차 시작 오름차순, 동률은 scheduleId 오름차순", async () => {
    const a = await signup("alice");
    const t = a.accessToken;
    await create(t, day("z", "2026-12-12"));
    await create(t, timed("t1", "2026-12-10", "00:00", "2026-12-10", "01:00"));
    await create(t, day("t2", "2026-12-10"));
    await create(t, {
      ...timed("w", "2026-12-01", "09:00", "2026-12-01", "10:00"),
      ...rule("WEEKLY"),
    });
    const res = await occ(t, "2026-12-01", "2026-12-20");
    assert.deepEqual(
      items(res).map((o) => `${o.title}@${o.startDate}`),
      [
        "w@2026-12-01",
        "w@2026-12-08",
        "t1@2026-12-10",
        "t2@2026-12-10",
        "z@2026-12-12",
        "w@2026-12-15",
      ],
    );
  });

  test("C15 범위 시작 전에 시작한 여러 날 회차도 포함(회차 값 그대로)", async () => {
    const a = await signup("alice");
    await create(a.accessToken, day("긴 일정", "2026-11-28", "2026-12-02"));
    await create(a.accessToken, {
      ...day("주간 연속", "2026-11-30", "2026-12-02"),
      ...rule("WEEKLY"),
    });
    const res = await occ(a.accessToken, "2026-12-01", "2026-12-05");
    const got = items(res).map((o) => `${o.title}@${o.startDate}~${o.endDate}`);
    assert.deepEqual(got.sort(), [
      "긴 일정@2026-11-28~2026-12-02",
      "주간 연속@2026-11-30~2026-12-02",
    ]);
  });
});
