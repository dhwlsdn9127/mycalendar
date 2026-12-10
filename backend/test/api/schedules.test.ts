// 일정 API: CRUD·완료와 가시성 쿼리 (BE-08).
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { after, beforeEach, describe, test } from "node:test";
import request from "supertest";
import { app } from "../../src/app.ts";
import { expandOccurrences } from "../../src/domain/recurrence.ts";
import { findVisible } from "../../src/modules/schedules/schedules.repo.ts";
import {
  defaultCategoryId,
  insertCategory,
  insertSchedule,
  insertShareCategory,
  insertShareRequest,
  pool,
  resetDb,
  signup,
} from "../helpers.ts";

beforeEach(resetDb);
after(() => pool.end());

const auth = (r: request.Test, token: string) =>
  r.set("Authorization", `Bearer ${token}`);
const post = (t: string, body: unknown) =>
  auth(request(app).post("/v1/schedules"), t).send(body as object);
const get = (t: string, id: number | string) =>
  auth(request(app).get(`/v1/schedules/${id}`), t);
const patch = (t: string, id: number | string, body: unknown) =>
  auth(request(app).patch(`/v1/schedules/${id}`), t).send(body as object);
const del = (t: string, id: number | string) =>
  auth(request(app).delete(`/v1/schedules/${id}`), t);
const put = (t: string, id: number | string, body: unknown) =>
  auth(request(app).put(`/v1/schedules/${id}/completion`), t).send(
    body as object,
  );

const allDay = {
  title: "회의",
  allDay: true,
  startDate: "2099-12-10",
  endDate: "2099-12-10",
};
const timed = {
  title: "회의",
  allDay: false,
  startDate: "2099-12-10",
  startTime: "10:00",
  endDate: "2099-12-10",
  endTime: "11:00",
};
const weekly = { frequency: "WEEKLY", untilDate: null };

const omit = (o: object, ...keys: string[]) =>
  Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));
const rows = async (sql: string, params: unknown[] = []) =>
  (await pool.query(sql, params)).rows;
const countSchedules = async (ownerId?: number) =>
  (
    await rows(
      "SELECT 1 FROM schedules WHERE $1::bigint IS NULL OR owner_id = $1",
      [ownerId ?? null],
    )
  ).length;
// 행 전체 스냅샷(불변 검증용)
const snapshot = async (id: number | string) =>
  (
    await rows(
      "SELECT to_jsonb(s) AS r FROM schedules s WHERE schedule_id = $1",
      [id],
    )
  )[0]?.r;

const created = async (t: string, body: object) => {
  const res = await post(t, body);
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body as Record<string, unknown> & { scheduleId: number };
};
const assertFields = (res: request.Response, fields: object) => {
  assert.equal(res.status, 400, JSON.stringify(res.body));
  assert.equal(res.body.error.code, "VALIDATION_FAILED");
  assert.deepEqual(res.body.error.fields, fields);
};
const assertError = (res: request.Response, status: number, code: string) => {
  assert.equal(res.status, status, JSON.stringify(res.body));
  assert.equal(res.body.error.code, code);
};

// A(조회자)·B(제공자)·C(무관). B의 '업무'(공유)·'개인'(비공유). A→B 공유 요청에 '업무'를 연결한다.
async function setup(shareStatus = "APPROVED") {
  const a = await signup("alice");
  const b = await signup("bobby");
  const c = await signup("carol");
  const work = await insertCategory(b.userId, "업무");
  const priv = await insertCategory(b.userId, "개인");
  const sr = await insertShareRequest(a.userId, b.userId, shareStatus);
  await insertShareCategory(sr, work, b.userId);
  const bWork = await created(b.accessToken, {
    ...allDay,
    title: "공유일정",
    memo: "비밀메모",
    categoryId: work,
  });
  const bPriv = await created(b.accessToken, { ...allDay, categoryId: priv });
  const cSid = await insertSchedule(
    c.userId,
    await defaultCategoryId(c.userId),
  );
  return {
    a,
    b,
    c,
    work,
    priv,
    bWork: bWork.scheduleId,
    bPriv: bPriv.scheduleId,
    cSid,
  };
}

describe("일정 API", () => {
  test("T1 인증 없이 5개 경로 → 401 AUTH_TOKEN_INVALID", async () => {
    for (const res of [
      await request(app).post("/v1/schedules").send(allDay),
      await request(app).get("/v1/schedules/1"),
      await request(app).patch("/v1/schedules/1").send({ title: "a" }),
      await request(app).delete("/v1/schedules/1"),
      await request(app)
        .put("/v1/schedules/1/completion")
        .send({ completed: true }),
    ])
      assertError(res, 401, "AUTH_TOKEN_INVALID");
  });

  test("T2 종일·categoryId 생략 → 201, 필수 15필드, 기본 카테고리", async () => {
    const a = await signup("alice");
    const res = await post(a.accessToken, allDay);
    assert.equal(res.status, 201);
    assert.deepEqual(Object.keys(res.body).sort(), [
      "allDay",
      "categoryId",
      "categoryName",
      "completed",
      "endDate",
      "endTime",
      "memo",
      "progressStatus",
      "providerId",
      "providerName",
      "recurrence",
      "scheduleId",
      "startDate",
      "startTime",
      "title",
    ]);
    assert.equal(typeof res.body.scheduleId, "number");
    assert.equal(res.body.categoryId, await defaultCategoryId(a.userId));
    const rest = omit(res.body, "scheduleId", "categoryId");
    assert.deepEqual(rest, {
      title: "회의",
      memo: null,
      categoryName: "기본",
      allDay: true,
      startDate: "2099-12-10",
      startTime: null,
      endDate: "2099-12-10",
      endTime: null,
      recurrence: null,
      completed: false,
      progressStatus: "NOT_STARTED",
      providerId: null,
      providerName: null,
    });
  });

  test("T3 categoryId null → 201 기본 카테고리", async () => {
    const a = await signup("alice");
    const res = await post(a.accessToken, { ...allDay, categoryId: null });
    assert.equal(res.status, 201);
    assert.equal(res.body.categoryName, "기본");
  });

  test("T4 시간 지정·매주 무한·내 카테고리·메모", async () => {
    const a = await signup("alice");
    const cat = await insertCategory(a.userId, "업무");
    const res = await post(a.accessToken, {
      ...timed,
      memo: "메모",
      categoryId: cat,
      recurrence: weekly,
    });
    assert.equal(res.status, 201);
    assert.equal(res.body.startTime, "10:00");
    assert.equal(res.body.endTime, "11:00");
    assert.equal(res.body.categoryId, cat);
    assert.equal(res.body.categoryName, "업무");
    assert.equal(res.body.memo, "메모");
    assert.deepEqual(res.body.recurrence, {
      frequency: "WEEKLY",
      untilDate: null,
    });
  });

  test("T5 남의·없는 카테고리 → 404 CATEGORY_NOT_FOUND, 행 없음", async () => {
    const s = await setup();
    const before = await countSchedules(s.a.userId);
    for (const categoryId of [s.work, s.priv, 999999])
      assertError(
        await post(s.a.accessToken, { ...allDay, categoryId }),
        404,
        "CATEGORY_NOT_FOUND",
      );
    assert.equal(await countSchedules(s.a.userId), before);
  });

  describe("T6 title", () => {
    for (const [name, body] of [
      ["누락", {}],
      ["빈 문자열", { title: "" }],
      ["공백만", { title: "  " }],
    ] as const)
      test(`${name} → REQUIRED`, async () => {
        const a = await signup("alice");
        const rest = omit(allDay, "title");
        assertFields(await post(a.accessToken, { ...rest, ...body }), {
          title: "REQUIRED",
        });
      });
    test("101자 → TOO_LONG", async () => {
      const a = await signup("alice");
      assertFields(
        await post(a.accessToken, { ...allDay, title: "a".repeat(101) }),
        {
          title: "TOO_LONG",
        },
      );
    });
    test("이모지 100자 → 201", async () => {
      const a = await signup("alice");
      const title = "😀".repeat(100);
      const res = await post(a.accessToken, { ...allDay, title });
      assert.equal(res.status, 201);
      assert.equal(res.body.title, title);
    });
    test("앞뒤 공백 제거", async () => {
      const a = await signup("alice");
      const res = await post(a.accessToken, { ...allDay, title: " 회의 " });
      assert.equal(res.status, 201);
      assert.equal(res.body.title, "회의");
    });
  });

  describe("T7 memo", () => {
    test("1000자 → 201", async () => {
      const a = await signup("alice");
      const res = await post(a.accessToken, {
        ...allDay,
        memo: "m".repeat(1000),
      });
      assert.equal(res.status, 201);
      assert.equal(res.body.memo.length, 1000);
    });
    test("1001자 → TOO_LONG", async () => {
      const a = await signup("alice");
      assertFields(
        await post(a.accessToken, { ...allDay, memo: "m".repeat(1001) }),
        {
          memo: "TOO_LONG",
        },
      );
    });
    for (const memo of ["  ", null]) {
      test(`${JSON.stringify(memo)} → null`, async () => {
        const a = await signup("alice");
        const res = await post(a.accessToken, { ...allDay, memo });
        assert.equal(res.status, 201);
        assert.equal(res.body.memo, null);
      });
    }
  });

  describe("T8 날짜 형식", () => {
    for (const startDate of [
      "2027-02-30",
      "2027-02-29",
      "2026-13-01",
      "2026-1-5",
      "2026/12/10",
      20261210,
      "0000-01-01",
    ])
      test(`startDate ${JSON.stringify(startDate)} → INVALID_FORMAT`, async () => {
        const a = await signup("alice");
        assertFields(await post(a.accessToken, { ...allDay, startDate }), {
          startDate: "INVALID_FORMAT",
        });
        assert.equal(await countSchedules(), 0);
      });
    test("윤일 2028-02-29 → 201", async () => {
      const a = await signup("alice");
      const res = await post(a.accessToken, {
        ...allDay,
        startDate: "2028-02-29",
      });
      assert.equal(res.status, 201);
      assert.equal(res.body.startDate, "2028-02-29");
    });
  });

  describe("T9 시간 형식", () => {
    for (const startTime of ["24:00", "9:00", "10:00:00", "10:60"])
      test(`startTime ${startTime} → INVALID_FORMAT`, async () => {
        const a = await signup("alice");
        assertFields(
          await post(a.accessToken, {
            ...timed,
            startTime,
            endDate: "2099-12-11",
          }),
          { startTime: "INVALID_FORMAT" },
        );
      });
    test("00:00 시작 · 23:59 종료 → 201", async () => {
      const a = await signup("alice");
      const res = await post(a.accessToken, {
        ...timed,
        startTime: "00:00",
        endTime: "23:59",
      });
      assert.equal(res.status, 201);
      assert.equal(res.body.startTime, "00:00");
      assert.equal(res.body.endTime, "23:59");
    });
    test("23:59 시작 → 201", async () => {
      const a = await signup("alice");
      const res = await post(a.accessToken, {
        ...timed,
        startTime: "23:59",
        endDate: "2099-12-11",
        endTime: "00:00",
      });
      assert.equal(res.status, 201);
      assert.equal(res.body.startTime, "23:59");
    });
  });

  test("T10 allDay와 시간의 정합", async () => {
    const a = await signup("alice");
    assertFields(
      await post(a.accessToken, { ...timed, startTime: null, endTime: null }),
      { startTime: "REQUIRED", endTime: "REQUIRED" },
    );
    const noTimes = omit(timed, "startTime", "endTime");
    assertFields(await post(a.accessToken, noTimes), {
      startTime: "REQUIRED",
      endTime: "REQUIRED",
    });
    assertFields(await post(a.accessToken, { ...allDay, startTime: "10:00" }), {
      startTime: "INVALID_FORMAT",
    });
    const noAllDay = omit(allDay, "allDay");
    assertFields(await post(a.accessToken, noAllDay), { allDay: "REQUIRED" });
  });

  test("T11 시작=종료 허용 (시간·종일)", async () => {
    const a = await signup("alice");
    assert.equal(
      (await post(a.accessToken, { ...timed, endTime: "10:00" })).status,
      201,
    );
    assert.equal((await post(a.accessToken, allDay)).status, 201);
  });

  test("T12 종료가 시작보다 앞 → END_BEFORE_START, 행 없음", async () => {
    const a = await signup("alice");
    assertFields(
      await post(a.accessToken, { ...allDay, startDate: "2099-12-11" }),
      { endDate: "END_BEFORE_START" },
    );
    assertFields(
      await post(a.accessToken, {
        ...timed,
        startTime: "11:00",
        endTime: "10:00",
      }),
      { endDate: "END_BEFORE_START" },
    );
    assert.equal(await countSchedules(), 0);
  });

  test("T13 반복 규칙 검증", async () => {
    const a = await signup("alice");
    const rec = (recurrence: unknown) =>
      post(a.accessToken, { ...allDay, recurrence });
    assertFields(await rec({ frequency: "WEEKLY", untilDate: "2099-12-09" }), {
      "recurrence.untilDate": "UNTIL_BEFORE_START",
    });
    const same = await rec({ frequency: "DAILY", untilDate: "2099-12-10" });
    assert.equal(same.status, 201);
    assert.deepEqual(same.body.recurrence, {
      frequency: "DAILY",
      untilDate: "2099-12-10",
    });
    assertFields(await rec({ frequency: "BIWEEKLY", untilDate: null }), {
      "recurrence.frequency": "INVALID_FORMAT",
    });
    assertFields(await rec({ frequency: "WEEKLY" }), {
      "recurrence.untilDate": "REQUIRED",
    });
  });

  test("T14 내 일정 GET = POST 응답", async () => {
    const a = await signup("alice");
    const c = await created(a.accessToken, {
      ...timed,
      memo: "m",
      recurrence: weekly,
    });
    const res = await get(a.accessToken, c.scheduleId);
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, c);
  });

  test("T15 공유받은 일정 GET → 200 + provider 정보·메모", async () => {
    const s = await setup();
    const res = await get(s.a.accessToken, s.bWork);
    assert.equal(res.status, 200);
    assert.equal(res.body.providerId, s.b.userId);
    assert.equal(res.body.providerName, "bobby");
    assert.equal(res.body.memo, "비밀메모");
    assert.equal(res.body.categoryName, "업무");
  });

  test("T16 안 보이는 일정 → 404", async () => {
    const s = await setup();
    assertError(await get(s.a.accessToken, s.bPriv), 404, "SCHEDULE_NOT_FOUND");
    assertError(await get(s.c.accessToken, s.bWork), 404, "SCHEDULE_NOT_FOUND");
    const aSid = (await created(s.a.accessToken, allDay)).scheduleId;
    assertError(await get(s.b.accessToken, aSid), 404, "SCHEDULE_NOT_FOUND");
  });

  for (const status of ["REQUESTED", "STOPPED"])
    test(`T17 공유 ${status}(연결 행 남음) → 404`, async () => {
      const s = await setup(status);
      assertError(
        await get(s.a.accessToken, s.bWork),
        404,
        "SCHEDULE_NOT_FOUND",
      );
    });

  test("T18 없는·형식 틀린 id × 5경로 → 404 SCHEDULE_NOT_FOUND", async () => {
    const a = await signup("alice");
    for (const id of ["999999", "abc", "0", "1".repeat(20)])
      for (const res of [
        await get(a.accessToken, id),
        await patch(a.accessToken, id, { title: "x" }),
        await del(a.accessToken, id),
        await put(a.accessToken, id, { completed: true }),
      ])
        assertError(res, 404, "SCHEDULE_NOT_FOUND");
  });

  test("T19 progressStatus 계산", async () => {
    const a = await signup("alice");
    const status = async (body: object) =>
      (await created(a.accessToken, body)).progressStatus;
    const past = { ...allDay, startDate: "2000-01-01", endDate: "2000-01-01" };
    assert.equal(await status(past), "OVERDUE");
    assert.equal(await status(allDay), "NOT_STARTED");
    assert.equal(await status({ ...past, recurrence: weekly }), "IN_PROGRESS");
    const done = await created(a.accessToken, past);
    const res = await put(a.accessToken, done.scheduleId, { completed: true });
    assert.equal(res.body.progressStatus, "DONE");
  });

  test("T20 남의 비공유 일정은 전부 404, 행 불변", async () => {
    const s = await setup();
    const before = await snapshot(s.cSid);
    const t = s.a.accessToken;
    for (const res of [
      await get(t, s.cSid),
      await patch(t, s.cSid, { title: "x" }),
      await del(t, s.cSid),
      await put(t, s.cSid, { completed: true }),
    ])
      assertError(res, 404, "SCHEDULE_NOT_FOUND");
    assert.deepEqual(await snapshot(s.cSid), before);
  });

  test("T21 공유받은 일정 수정·삭제·완료 → 403 FORBIDDEN, 행 불변", async () => {
    const s = await setup();
    const before = await snapshot(s.bWork);
    const t = s.a.accessToken;
    for (const res of [
      await patch(t, s.bWork, { title: "x" }),
      await del(t, s.bWork),
      await put(t, s.bWork, { completed: true }),
    ])
      assertError(res, 403, "FORBIDDEN");
    assert.deepEqual(await snapshot(s.bWork), before);
  });

  test("T22 시간·카테고리만 PATCH → 나머지 불변", async () => {
    const a = await signup("alice");
    const cat = await insertCategory(a.userId, "운동");
    const c = await created(a.accessToken, {
      ...timed,
      memo: "m",
      recurrence: weekly,
    });
    const res = await patch(a.accessToken, c.scheduleId, {
      startTime: "13:00",
      endTime: "14:00",
      categoryId: cat,
    });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(res.body, {
      ...c,
      startTime: "13:00",
      endTime: "14:00",
      categoryId: cat,
      categoryName: "운동",
    });
    assert.deepEqual((await get(a.accessToken, c.scheduleId)).body, res.body);
  });

  test("T23 날짜만 PATCH → 시간 유지", async () => {
    const a = await signup("alice");
    const c = await created(a.accessToken, timed);
    const res = await patch(a.accessToken, c.scheduleId, {
      startDate: "2099-12-20",
      endDate: "2099-12-21",
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.startDate, "2099-12-20");
    assert.equal(res.body.endDate, "2099-12-21");
    assert.equal(res.body.startTime, "10:00");
    assert.equal(res.body.endTime, "11:00");
  });

  test("T24 시간 일정 → 종일 전환은 시간 null 동반 필요", async () => {
    const a = await signup("alice");
    const c = await created(a.accessToken, timed);
    assertFields(await patch(a.accessToken, c.scheduleId, { allDay: true }), {
      startTime: "INVALID_FORMAT",
      endTime: "INVALID_FORMAT",
    });
    const res = await patch(a.accessToken, c.scheduleId, {
      allDay: true,
      startTime: null,
      endTime: null,
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.allDay, true);
    assert.equal(res.body.startTime, null);
    assert.equal(res.body.endTime, null);
  });

  test("T25 종일 → {allDay:false}만 → REQUIRED", async () => {
    const a = await signup("alice");
    const c = await created(a.accessToken, allDay);
    assertFields(await patch(a.accessToken, c.scheduleId, { allDay: false }), {
      startTime: "REQUIRED",
      endTime: "REQUIRED",
    });
  });

  test("T26 기존 시작 앞 endDate → END_BEFORE_START, 불변", async () => {
    const a = await signup("alice");
    const c = await created(a.accessToken, {
      ...allDay,
      endDate: "2099-12-12",
    });
    const before = await snapshot(c.scheduleId);
    assertFields(
      await patch(a.accessToken, c.scheduleId, { endDate: "2099-12-09" }),
      { endDate: "END_BEFORE_START" },
    );
    assert.deepEqual(await snapshot(c.scheduleId), before);
  });

  test("T27 untilDate 뒤로 startDate 이동 → UNTIL_BEFORE_START", async () => {
    const a = await signup("alice");
    const c = await created(a.accessToken, {
      ...allDay,
      recurrence: { frequency: "WEEKLY", untilDate: "2099-12-31" },
    });
    const before = await snapshot(c.scheduleId);
    assertFields(
      await patch(a.accessToken, c.scheduleId, {
        startDate: "2100-01-05",
        endDate: "2100-01-05",
      }),
      { "recurrence.untilDate": "UNTIL_BEFORE_START" },
    );
    assert.deepEqual(await snapshot(c.scheduleId), before);
  });

  test("T28 {recurrence:null} → 반복 해제, 기간 불변", async () => {
    const a = await signup("alice");
    const c = await created(a.accessToken, {
      ...timed,
      recurrence: { frequency: "WEEKLY", untilDate: "2099-12-31" },
    });
    const res = await patch(a.accessToken, c.scheduleId, { recurrence: null });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { ...c, recurrence: null });
    const [r] = await rows(
      "SELECT recurrence_frequency AS f, recurrence_until AS u FROM schedules WHERE schedule_id = $1",
      [c.scheduleId],
    );
    assert.deepEqual(r, { f: null, u: null });
  });

  test("T29 반복 일정 시간 변경 → 같은 행, 모든 회차 반영, 삭제 시 전체 제거", async () => {
    const a = await signup("alice");
    const c = await created(a.accessToken, {
      ...allDay,
      startDate: "2026-12-01",
      endDate: "2026-12-01",
      recurrence: weekly,
    });
    const res = await patch(a.accessToken, c.scheduleId, {
      allDay: false,
      startTime: "14:00",
      endTime: "15:00",
    });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.scheduleId, c.scheduleId);
    assert.equal(await countSchedules(a.userId), 1);
    const occ = expandOccurrences(res.body, {
      from: "2026-12-01",
      to: "2026-12-31",
    });
    assert.equal(occ.length, 5);
    for (const o of occ) {
      assert.equal(o.startTime, "14:00");
      assert.equal(o.endTime, "15:00");
    }
    assert.equal((await del(a.accessToken, c.scheduleId)).status, 204);
    assert.equal(await countSchedules(a.userId), 0);
  });

  test("T30 PATCH 검증", async () => {
    const s = await setup();
    const c = await created(s.a.accessToken, allDay);
    const t = s.a.accessToken;
    assertError(
      await patch(t, c.scheduleId, { categoryId: s.work }),
      404,
      "CATEGORY_NOT_FOUND",
    );
    assertFields(await patch(t, c.scheduleId, { categoryId: null }), {
      categoryId: "REQUIRED",
    });
    assert.equal((await patch(t, c.scheduleId, {})).status, 400);
    assertFields(await patch(t, c.scheduleId, { title: "" }), {
      title: "REQUIRED",
    });
  });

  test("T31 DELETE → 204 본문 없음, 이후 404", async () => {
    const a = await signup("alice");
    const c = await created(a.accessToken, allDay);
    const res = await del(a.accessToken, c.scheduleId);
    assert.equal(res.status, 204);
    assert.deepEqual(res.body, {});
    assert.equal(res.text, "");
    assertError(
      await get(a.accessToken, c.scheduleId),
      404,
      "SCHEDULE_NOT_FOUND",
    );
    assertError(
      await del(a.accessToken, c.scheduleId),
      404,
      "SCHEDULE_NOT_FOUND",
    );
  });

  test("T32 완료 표시 멱등, 취소 시 OVERDUE 복귀", async () => {
    const a = await signup("alice");
    const c = await created(a.accessToken, {
      ...allDay,
      startDate: "2000-01-01",
      endDate: "2000-01-01",
    });
    for (let i = 0; i < 2; i++) {
      const res = await put(a.accessToken, c.scheduleId, { completed: true });
      assert.equal(res.status, 200);
      assert.equal(res.body.completed, true);
      assert.equal(res.body.progressStatus, "DONE");
    }
    const res = await put(a.accessToken, c.scheduleId, { completed: false });
    assert.equal(res.body.completed, false);
    assert.equal(res.body.progressStatus, "OVERDUE");
  });

  test("T33 종료가 지나도 자동 완료 없음", async () => {
    const a = await signup("alice");
    const c = await created(a.accessToken, {
      ...allDay,
      startDate: "2000-01-01",
      endDate: "2000-01-01",
    });
    assert.equal(
      (await get(a.accessToken, c.scheduleId)).body.completed,
      false,
    );
    assert.equal(c.completed, false);
  });

  test("T34 반복 일정 완료 → 1행만 true", async () => {
    const a = await signup("alice");
    const c = await created(a.accessToken, { ...allDay, recurrence: weekly });
    await put(a.accessToken, c.scheduleId, { completed: true });
    const all = await rows(
      "SELECT completed FROM schedules WHERE owner_id = $1",
      [a.userId],
    );
    assert.deepEqual(all, [{ completed: true }]);
  });

  test("T35 completion 본문 검증", async () => {
    const a = await signup("alice");
    const c = await created(a.accessToken, allDay);
    assertFields(await put(a.accessToken, c.scheduleId, { completed: "yes" }), {
      completed: "INVALID_FORMAT",
    });
    assertFields(await put(a.accessToken, c.scheduleId, {}), {
      completed: "REQUIRED",
    });
  });

  test("T36 서버 TZ=America/New_York에서도 날짜·시간 문자열 그대로 (PR-35)", async () => {
    const a = await signup("alice");
    // eslint-disable-next-line no-restricted-properties
    const env = { SystemRoot: process.env.SystemRoot, TZ: "America/New_York" };
    const script = `
      const { default: request } = await import("supertest");
      const { app } = await import("./src/app.ts");
      const { pool } = await import("./src/db.ts");
      const h = { Authorization: "Bearer " + process.argv[1] };
      const body = ${JSON.stringify({
        ...timed,
        startDate: "2099-01-01",
        endDate: "2099-01-02",
        recurrence: { frequency: "DAILY", untilDate: "2099-03-01" },
      })};
      const c = await request(app).post("/v1/schedules").set(h).send(body);
      const g = await request(app).get("/v1/schedules/" + c.body.scheduleId).set(h);
      console.log(JSON.stringify({ c: c.body, g: g.body }));
      await pool.end();`;
    const r = spawnSync(
      process.execPath,
      [
        "--env-file=.env.test",
        "--input-type=module",
        "-e",
        script,
        a.accessToken,
      ],
      {
        cwd: new URL("../..", import.meta.url),
        env,
        encoding: "utf8",
        timeout: 30000,
      },
    );
    assert.equal(r.status, 0, r.stderr);
    const { c, g } = JSON.parse(r.stdout.trim().split("\n").pop() ?? "");
    for (const s of [c, g]) {
      assert.match(s.startDate, /^\d{4}-\d{2}-\d{2}$/);
      assert.match(s.endDate, /^\d{4}-\d{2}-\d{2}$/);
      assert.match(s.startTime, /^\d{2}:\d{2}$/);
      assert.match(s.endTime, /^\d{2}:\d{2}$/);
      assert.equal(s.startDate, "2099-01-01");
      assert.equal(s.endDate, "2099-01-02");
      assert.equal(s.startTime, "10:00");
      assert.equal(s.endTime, "11:00");
      assert.equal(s.recurrence.untilDate, "2099-03-01");
    }
    const [row] = await rows(
      "SELECT start_date::text AS sd, start_time::text AS st FROM schedules WHERE schedule_id = $1",
      [c.scheduleId],
    );
    assert.deepEqual(row, { sd: "2099-01-01", st: "10:00:00" });
  });

  test("T37 findVisible(필터 없음) → 내 일정 + 공유받은 '업무' 일정만", async () => {
    const s = await setup();
    const mine = await created(s.a.accessToken, allDay);
    const items = await findVisible(pool, String(s.a.userId));
    assert.deepEqual(
      items.map((i) => i.scheduleId).sort((x, y) => x - y),
      [s.bWork, mine.scheduleId].sort((x, y) => x - y),
    );
  });
});
