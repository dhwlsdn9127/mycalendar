// 일정 목록 API: 필터·기간·정렬 (BE-09, SC-07, SC-08, SC-14).
import assert from "node:assert/strict";
import { after, beforeEach, describe, test } from "node:test";
import request from "supertest";
import { app } from "../../src/app.ts";
import {
  defaultCategoryId,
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
type Item = Body & { scheduleId: number; title: string };

const auth = (r: request.Test, token: string) =>
  r.set("Authorization", `Bearer ${token}`);
const list = (token: string, query = "") =>
  auth(request(app).get(`/v1/schedules?${query}`), token);
const create = async (token: string, body: Body): Promise<number> => {
  const res = await auth(request(app).post("/v1/schedules"), token).send(body);
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.scheduleId;
};
const complete = (token: string, id: number, completed: boolean) =>
  auth(request(app).put(`/v1/schedules/${id}/completion`), token).send({
    completed,
  });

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
const weekly = { frequency: "WEEKLY", untilDate: null };

const items = (res: request.Response): Item[] => {
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body.items;
};
const titles = (res: request.Response) => items(res).map((i) => i.title);
const sorted = (res: request.Response) => titles(res).sort();

const assertFields = (res: request.Response, fields: object) => {
  assert.equal(res.status, 400, JSON.stringify(res.body));
  assert.equal(res.body.error.code, "VALIDATION_FAILED");
  assert.deepEqual(res.body.error.fields, fields);
};

// A(조회자)·B(제공자)·C(제공자)·D(무관). A→B('업무')·A→C(기본) APPROVED.
async function users() {
  const a = await signup("alice");
  const b = await signup("bobby");
  const c = await signup("carol");
  const d = await signup("daniel");
  const work = await insertCategory(b.userId, "업무");
  const priv = await insertCategory(b.userId, "개인");
  const exercise = await insertCategory(a.userId, "운동");
  await insertShareCategory(
    await insertShareRequest(a.userId, b.userId, "APPROVED"),
    work,
    b.userId,
  );
  await insertShareCategory(
    await insertShareRequest(a.userId, c.userId, "APPROVED"),
    await defaultCategoryId(c.userId),
    c.userId,
  );
  return { a, b, c, d, work, priv, exercise };
}
type Ctx = Awaited<ReturnType<typeof users>>;

// 기본 데이터. 날짜는 2026-12 고정이며 진행 상태는 단정하지 않는다.
async function setup() {
  const x = await users();
  const { a, b, c, d } = x;
  await create(a.accessToken, day("a1", "2026-12-11"));
  await create(a.accessToken, {
    ...day("a2", "2026-12-12"),
    categoryId: x.exercise,
  });
  await create(b.accessToken, {
    ...timed("b1", "2026-12-01", "09:00", "2026-12-01", "10:00"),
    categoryId: x.work,
    recurrence: weekly,
  });
  await create(b.accessToken, {
    ...day("b2", "2026-12-09", "2026-12-10"),
    categoryId: x.work,
  });
  await create(b.accessToken, {
    ...day("b3", "2026-12-17"),
    categoryId: x.work,
  });
  await create(b.accessToken, {
    ...day("b4", "2026-12-12"),
    categoryId: x.priv,
  });
  await create(c.accessToken, day("c1", "2026-12-13"));
  await create(d.accessToken, day("d1", "2026-12-12"));
  return x;
}

// 진행 상태 검증용(2000·2099·무한 반복으로 오늘 날짜와 무관). A 일정 p1~p4, B '업무' bx.
async function setupProgress() {
  const x = await users();
  const { a, b } = x;
  const p1 = await create(a.accessToken, day("p1", "2000-01-01"));
  await create(a.accessToken, day("p2", "2099-01-01"));
  const p3 = await create(a.accessToken, {
    ...day("p3", "2000-01-03"),
    recurrence: weekly,
  });
  const p4 = await create(a.accessToken, day("p4", "2000-01-05"));
  assert.equal((await complete(a.accessToken, p4, true)).status, 200);
  await create(b.accessToken, {
    ...day("bx", "2000-01-02"),
    categoryId: x.work,
  });
  return { ...x, p1, p3 };
}

const SC14 = "providerId=%B&providerId=%C&from=2026-12-10&to=2026-12-16";
const ids = (x: Ctx) => ({ B: x.b.userId, C: x.c.userId, D: x.d.userId });

describe("GET /v1/schedules 필터·정렬", () => {
  test("L1 토큰 없음 → 401", async () => {
    const res = await request(app).get("/v1/schedules");
    assert.equal(res.status, 401);
    assert.equal(res.body.error.code, "AUTH_TOKEN_INVALID");
  });

  test("L2 파라미터 없음 → 내 일정+공유받은 일정, 15필드(Schedule)", async () => {
    const x = await setup();
    const res = await list(x.a.accessToken);
    assert.deepEqual(sorted(res), ["a1", "a2", "b1", "b2", "b3", "c1"]);
    for (const i of items(res))
      assert.deepEqual(Object.keys(i).sort(), [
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
    const b1 = items(res).find((i) => i.title === "b1");
    assert.equal(b1?.providerId, x.b.userId);
    assert.equal(b1?.providerName, "bobby");
    assert.equal(items(res).find((i) => i.title === "a1")?.providerId, null);
  });

  test("L3 SC-14 providerId=B&C + 기간 12/10~12/16 → b1(첫 회차 12/01 1건)·b2·c1", async () => {
    const x = await setup();
    const { B, C } = ids(x);
    const res = await list(
      x.a.accessToken,
      SC14.replace("%B", String(B)).replace("%C", String(C)),
    );
    assert.deepEqual(sorted(res), ["b1", "b2", "c1"]);
    const b1 = items(res).filter((i) => i.title === "b1");
    assert.equal(b1.length, 1);
    assert.equal(b1[0].startDate, "2026-12-01");
  });

  test("L4 providerId=B&C 기간 없음 → 내 일정 제외", async () => {
    const x = await setup();
    const { B, C } = ids(x);
    const res = await list(x.a.accessToken, `providerId=${B}&providerId=${C}`);
    assert.deepEqual(sorted(res), ["b1", "b2", "b3", "c1"]);
  });

  test("L5 mine 조합", async () => {
    const x = await setup();
    const t = x.a.accessToken;
    assert.deepEqual(sorted(await list(t, "mine=true")), ["a1", "a2"]);
    assert.deepEqual(
      sorted(await list(t, `mine=true&providerId=${x.b.userId}`)),
      ["a1", "a2", "b1", "b2", "b3"],
    );
    assert.deepEqual(
      sorted(await list(t, "mine=false")),
      sorted(await list(t)),
    );
  });

  test("L6 categoryId는 내 일정에만, 공유받은 일정은 빠진다", async () => {
    const x = await setup();
    const t = x.a.accessToken;
    assert.deepEqual(sorted(await list(t, `categoryId=${x.exercise}`)), ["a2"]);
    assert.deepEqual(
      items(await list(t, `categoryId=${x.exercise}&providerId=${x.b.userId}`)),
      [],
    );
    assert.deepEqual(items(await list(t, `categoryId=${x.work}`)), []);
  });

  test("L7 공유 안 받은 사용자·자신·없는 ID → 오류 없이 빈 목록", async () => {
    const x = await setup();
    for (const id of [x.d.userId, x.a.userId, 999999])
      assert.deepEqual(
        items(await list(x.a.accessToken, `providerId=${id}`)),
        [],
      );
  });

  test("L8 기간은 겹침 기준, 경계 접촉 포함", async () => {
    const x = await setup();
    const one = sorted(
      await list(x.a.accessToken, "from=2026-12-10&to=2026-12-10"),
    );
    assert.ok(one.includes("b2"));
    assert.ok(!one.includes("a1"));
    const nine = sorted(
      await list(x.a.accessToken, "from=2026-12-09&to=2026-12-09"),
    );
    assert.ok(nine.includes("b2"));
  });

  test("L9 progressStatus 필터(복수 OR)", async () => {
    const x = await setupProgress();
    const t = x.a.accessToken;
    assert.deepEqual(sorted(await list(t, "progressStatus=OVERDUE")), [
      "bx",
      "p1",
    ]);
    assert.deepEqual(sorted(await list(t, "progressStatus=NOT_STARTED")), [
      "p2",
    ]);
    assert.deepEqual(
      sorted(await list(t, "progressStatus=OVERDUE&progressStatus=DONE")),
      ["bx", "p1", "p4"],
    );
    assert.equal((await complete(t, x.p1, true)).status, 200);
    assert.deepEqual(sorted(await list(t, "progressStatus=OVERDUE")), ["bx"]);
  });

  test("L10 SC-07 무한 반복 일정 완료는 DONE에만, 해제하면 IN_PROGRESS", async () => {
    const x = await setupProgress();
    const t = x.a.accessToken;
    assert.ok(
      sorted(await list(t, "progressStatus=IN_PROGRESS")).includes("p3"),
    );
    assert.equal((await complete(t, x.p3, true)).status, 200);
    assert.ok(sorted(await list(t, "progressStatus=DONE")).includes("p3"));
    assert.ok(
      !sorted(await list(t, "progressStatus=IN_PROGRESS")).includes("p3"),
    );
    assert.equal((await complete(t, x.p3, false)).status, 200);
    assert.ok(
      sorted(await list(t, "progressStatus=IN_PROGRESS")).includes("p3"),
    );
    assert.ok(!sorted(await list(t, "progressStatus=DONE")).includes("p3"));
  });

  test("L11 출처+기간+progressStatus는 AND(L3 결과 중 상태가 맞는 것)", async () => {
    const x = await setup();
    const { B, C } = ids(x);
    const q = SC14.replace("%B", String(B)).replace("%C", String(C));
    const base = items(await list(x.a.accessToken, q));
    const expected = base
      .filter((i) => i.progressStatus === "NOT_STARTED")
      .map((i) => i.title)
      .sort();
    assert.deepEqual(
      sorted(await list(x.a.accessToken, `${q}&progressStatus=NOT_STARTED`)),
      expected,
    );
  });

  test("L12 from > to → 400 fields.to END_BEFORE_START", async () => {
    const x = await users();
    assertFields(await list(x.a.accessToken, "from=2026-12-16&to=2026-12-10"), {
      to: "END_BEFORE_START",
    });
  });

  test("L13 sort·order 허용값 밖 → 400 INVALID_FORMAT", async () => {
    const x = await users();
    const t = x.a.accessToken;
    assertFields(await list(t, "sort=foo"), { sort: "INVALID_FORMAT" });
    assertFields(await list(t, "order=up"), { order: "INVALID_FORMAT" });
    assertFields(await list(t, "sort=foo&order=up"), {
      sort: "INVALID_FORMAT",
      order: "INVALID_FORMAT",
    });
  });

  test("L14 from·to 한쪽만 → 빠진 쪽 REQUIRED", async () => {
    const x = await users();
    assertFields(await list(x.a.accessToken, "from=2026-12-10"), {
      to: "REQUIRED",
    });
    assertFields(await list(x.a.accessToken, "to=2026-12-10"), {
      from: "REQUIRED",
    });
  });

  test("L15 형식 오류 → 400 INVALID_FORMAT(키는 파라미터명)", async () => {
    const x = await users();
    const cases: [string, string][] = [
      ["from=2026-12-1&to=2026-12-10", "from"],
      ["providerId=abc", "providerId"],
      ["providerId=0", "providerId"],
      ["providerId=", "providerId"],
      ["providerId=12345678901234567890", "providerId"],
      ["providerId=1&providerId=abc", "providerId"],
      ["categoryId=-1", "categoryId"],
      ["progressStatus=LATE", "progressStatus"],
      ["mine=yes", "mine"],
      ["mine=true&mine=true", "mine"],
    ];
    for (const [q, key] of cases)
      assertFields(await list(x.a.accessToken, q), { [key]: "INVALID_FORMAT" });
  });

  test("L16 모르는 쿼리 키는 무시", async () => {
    const x = await users();
    assert.equal((await list(x.a.accessToken, "x=1")).status, 200);
  });

  test("L17 기본 정렬: 시작 오름차순, 동률은 scheduleId 오름차순", async () => {
    const x = await sortData();
    assert.deepEqual(titles(await list(x.a.accessToken)), [
      "b1",
      "t4",
      "t1",
      "t2",
      "z",
    ]);
    assert.equal(
      items(await list(x.a.accessToken, "sort=start&order=asc"))[0].startDate,
      "2026-12-01",
    );
  });

  test("L18 sort·order 조합, 종일의 종료는 24:00, 동률은 항상 id 오름차순", async () => {
    const x = await sortData();
    const t = x.a.accessToken;
    assert.deepEqual(titles(await list(t, "sort=start&order=desc")), [
      "z",
      "t1",
      "t2",
      "t4",
      "b1",
    ]);
    assert.deepEqual(titles(await list(t, "sort=end&order=asc")), [
      "b1",
      "t1",
      "t4",
      "t2",
      "z",
    ]);
    assert.deepEqual(titles(await list(t, "sort=end&order=desc")), [
      "z",
      "t2",
      "t1",
      "t4",
      "b1",
    ]);
  });

  test("L19 0001~9999 범위 + 매일 무한 반복 → 2초 안에 1건", async () => {
    const x = await users();
    await create(x.a.accessToken, {
      ...day("daily", "2000-01-01"),
      recurrence: { frequency: "DAILY", untilDate: null },
    });
    const t0 = Date.now();
    const res = await list(x.a.accessToken, "from=0001-01-01&to=9999-12-31");
    assert.ok(Date.now() - t0 < 2000, "2초 안에 끝나야 한다");
    assert.deepEqual(titles(res), ["daily"]);
  });
});

// 생성 순서(id 순): z, t1, t2, t4, b1. 동률(시작 t1=t2, 종료 t1=t4)로 id 정렬을 확인한다.
async function sortData() {
  const x = await users();
  const t = x.a.accessToken;
  await create(t, day("z", "2026-12-20"));
  await create(t, timed("t1", "2026-12-05", "00:00", "2026-12-05", "01:00"));
  await create(t, day("t2", "2026-12-05"));
  await create(t, timed("t4", "2026-12-04", "23:00", "2026-12-05", "01:00"));
  await create(x.b.accessToken, {
    ...timed("b1", "2026-12-01", "09:00", "2026-12-01", "10:00"),
    categoryId: x.work,
    recurrence: weekly,
  });
  return x;
}
