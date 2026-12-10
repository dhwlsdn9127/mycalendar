// 카테고리 API: 목록·생성·이름 변경·삭제 (BE-07).
import assert from "node:assert/strict";
import { after, beforeEach, describe, test } from "node:test";
import request from "supertest";
import { app } from "../../src/app.ts";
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
const list = (t: string) => auth(request(app).get("/v1/categories"), t);
const create = (t: string, body: unknown) =>
  auth(request(app).post("/v1/categories"), t).send(body as object);
const rename = (t: string, id: number | string, body: unknown) =>
  auth(request(app).patch(`/v1/categories/${id}`), t).send(body as object);
const remove = (t: string, id: number | string) =>
  auth(request(app).delete(`/v1/categories/${id}`), t);

const rows = async (sql: string, params: unknown[] = []) =>
  (await pool.query(sql, params)).rows;
const countCategories = async (ownerId: number) =>
  (await rows("SELECT 1 FROM categories WHERE owner_id = $1", [ownerId]))
    .length;
const scheduleCategories = async (ownerId: number) =>
  (
    await rows(
      "SELECT category_id FROM schedules WHERE owner_id = $1 ORDER BY schedule_id",
      [ownerId],
    )
  ).map((r) => Number(r.category_id));
const makeWeekly = (scheduleId: number) =>
  pool.query(
    "UPDATE schedules SET recurrence_frequency = 'WEEKLY' WHERE schedule_id = $1",
    [scheduleId],
  );

const assertNotFound = (res: request.Response) => {
  assert.equal(res.status, 404);
  assert.equal(res.body.error.code, "CATEGORY_NOT_FOUND");
};

describe("카테고리 API", () => {
  test("C1 인증 없이 4개 메서드 → 401 AUTH_TOKEN_INVALID", async () => {
    for (const res of [
      await request(app).get("/v1/categories"),
      await request(app).post("/v1/categories").send({ name: "a" }),
      await request(app).patch("/v1/categories/1").send({ name: "a" }),
      await request(app).delete("/v1/categories/1"),
    ]) {
      assert.equal(res.status, 401);
      assert.equal(res.body.error.code, "AUTH_TOKEN_INVALID");
    }
  });

  test("C2 가입 직후 목록은 기본 카테고리 1개 (BR-05)", async () => {
    const a = await signup("jiyoung");
    const res = await list(a.accessToken);
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, {
      items: [
        {
          categoryId: await defaultCategoryId(a.userId),
          name: "기본",
          isDefault: true,
          scheduleCount: 0,
        },
      ],
    });
  });

  test("C3 id 오름차순·scheduleCount(반복 일정은 1건)·타인 카테고리 제외", async () => {
    const a = await signup("jiyoung");
    const b = await signup("minsu01");
    const work = await insertCategory(a.userId, "업무");
    await makeWeekly(await insertSchedule(a.userId, work));
    await insertSchedule(a.userId, work);
    await insertCategory(b.userId, "B것");
    const res = await list(a.accessToken);
    assert.deepEqual(
      res.body.items.map((i: { name: string }) => i.name),
      ["기본", "업무"],
    );
    assert.equal(res.body.items[0].scheduleCount, 0);
    assert.equal(res.body.items[1].categoryId, work);
    assert.equal(res.body.items[1].scheduleCount, 2);
  });

  test("C4 생성은 trim 후 저장, 201", async () => {
    const a = await signup("jiyoung");
    const res = await create(a.accessToken, { name: " 업무 " });
    assert.equal(res.status, 201);
    assert.deepEqual(res.body, {
      categoryId: res.body.categoryId,
      name: "업무",
      isDefault: false,
      scheduleCount: 0,
    });
    const r = await rows("SELECT name FROM categories WHERE category_id = $1", [
      res.body.categoryId,
    ]);
    assert.equal(r[0].name, "업무");
  });

  test("C5 같은 이름(공백 차이 포함) → 409 CATEGORY_NAME_TAKEN (BR-06)", async () => {
    const a = await signup("jiyoung");
    await insertCategory(a.userId, "업무");
    const before = await countCategories(a.userId);
    for (const name of ["업무", "  업무 "]) {
      const res = await create(a.accessToken, { name });
      assert.equal(res.status, 409);
      assert.equal(res.body.error.code, "CATEGORY_NAME_TAKEN");
    }
    assert.equal(await countCategories(a.userId), before);
  });

  test("C6 대소문자만 다른 이름은 허용", async () => {
    const a = await signup("jiyoung");
    await insertCategory(a.userId, "work");
    const res = await create(a.accessToken, { name: "Work" });
    assert.equal(res.status, 201);
  });

  test("C7 다른 사용자는 같은 이름 사용 가능 (BR-06)", async () => {
    const a = await signup("jiyoung");
    const b = await signup("minsu01");
    await insertCategory(a.userId, "업무");
    assert.equal((await create(b.accessToken, { name: "업무" })).status, 201);
  });

  const invalid: [string, unknown, string][] = [
    ["누락", {}, "REQUIRED"],
    ["공백", { name: "   " }, "REQUIRED"],
    ["공백·개행", { name: " \n " }, "REQUIRED"],
    ["21자", { name: "a".repeat(21) }, "TOO_LONG"],
    ["이모지 21자", { name: "😀".repeat(21) }, "TOO_LONG"],
    ["숫자", { name: 123 }, "INVALID_FORMAT"],
  ];
  for (const [title, body, code] of invalid) {
    test(`C8 생성 이름 ${title} → 400 ${code}`, async () => {
      const a = await signup("jiyoung");
      const res = await create(a.accessToken, body);
      assert.equal(res.status, 400);
      assert.equal(res.body.error.code, "VALIDATION_FAILED");
      assert.deepEqual(res.body.error.fields, { name: code });
    });
  }

  test("C9 경계 20자·이모지 20자 → 201 저장값 동일", async () => {
    const a = await signup("jiyoung");
    for (const name of ["a".repeat(20), "😀".repeat(20)]) {
      const res = await create(a.accessToken, { name });
      assert.equal(res.status, 201);
      assert.equal(res.body.name, name);
    }
  });

  test("C10 타인 카테고리 PATCH·DELETE → 404, 데이터 불변", async () => {
    const a = await signup("jiyoung");
    const b = await signup("minsu01");
    const bc = await insertCategory(b.userId, "B업무");
    const s = await insertSchedule(b.userId, bc);
    assertNotFound(await rename(a.accessToken, bc, { name: "해킹" }));
    assertNotFound(await remove(a.accessToken, bc));
    const c = await rows("SELECT name FROM categories WHERE category_id = $1", [
      bc,
    ]);
    assert.equal(c[0].name, "B업무");
    assert.deepEqual(await scheduleCategories(b.userId), [bc]);
    assert.ok(s > 0);
  });

  test("C11 형식이 틀리거나 없는 id → 404 (500 아님)", async () => {
    const a = await signup("jiyoung");
    for (const id of ["999999", "abc", "0", "1".repeat(20)]) {
      assertNotFound(await rename(a.accessToken, id, { name: "x" }));
      assertNotFound(await remove(a.accessToken, id));
    }
  });

  test("C12 이름 변경 200, scheduleCount 포함 (SC-17)", async () => {
    const a = await signup("jiyoung");
    const c = await insertCategory(a.userId, "운동");
    await insertSchedule(a.userId, c);
    const res = await rename(a.accessToken, c, { name: "헬스" });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, {
      categoryId: c,
      name: "헬스",
      isDefault: false,
      scheduleCount: 1,
    });
  });

  test("C13 다른 카테고리 이름으로 변경 → 409, 불변", async () => {
    const a = await signup("jiyoung");
    await insertCategory(a.userId, "업무");
    const c = await insertCategory(a.userId, "운동");
    const res = await rename(a.accessToken, c, { name: "업무" });
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, "CATEGORY_NAME_TAKEN");
    const r = await rows("SELECT name FROM categories WHERE category_id = $1", [
      c,
    ]);
    assert.equal(r[0].name, "운동");
  });

  test("C14 자기 이름 그대로 변경 → 200", async () => {
    const a = await signup("jiyoung");
    const c = await insertCategory(a.userId, "운동");
    assert.equal(
      (await rename(a.accessToken, c, { name: "운동" })).status,
      200,
    );
  });

  for (const [title, name, code] of [
    ["빈 문자열", "", "REQUIRED"],
    ["21자", "a".repeat(21), "TOO_LONG"],
  ]) {
    test(`C15 변경 이름 ${title} → 400 ${code}`, async () => {
      const a = await signup("jiyoung");
      const c = await insertCategory(a.userId, "운동");
      const res = await rename(a.accessToken, c, { name });
      assert.equal(res.status, 400);
      assert.equal(res.body.error.code, "VALIDATION_FAILED");
      assert.deepEqual(res.body.error.fields, { name: code });
    });
  }

  test("C16 기본 카테고리 이름 변경 허용, isDefault 유지", async () => {
    const a = await signup("jiyoung");
    const res = await rename(a.accessToken, await defaultCategoryId(a.userId), {
      name: "일반",
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.name, "일반");
    assert.equal(res.body.isDefault, true);
  });

  test("C17 기본 카테고리 삭제 → 409 DEFAULT_CATEGORY_UNDELETABLE, 불변", async () => {
    const a = await signup("jiyoung");
    const res = await remove(a.accessToken, await defaultCategoryId(a.userId));
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, "DEFAULT_CATEGORY_UNDELETABLE");
    assert.equal(await countCategories(a.userId), 1);
  });

  test("C18 삭제 시 일정이 기본 카테고리로 이동, 일정 수 유지", async () => {
    const a = await signup("jiyoung");
    const def = await defaultCategoryId(a.userId);
    const c = await insertCategory(a.userId, "헬스");
    await makeWeekly(await insertSchedule(a.userId, c));
    await insertSchedule(a.userId, c);
    await insertSchedule(a.userId, c);
    const res = await remove(a.accessToken, c);
    assert.equal(res.status, 204);
    assert.deepEqual(res.body, {});
    assert.equal(res.text, "");
    assert.deepEqual(await scheduleCategories(a.userId), [def, def, def]);
    assert.equal(await countCategories(a.userId), 1);
    assertNotFound(await remove(a.accessToken, c));
  });

  test("C19 삭제하면 공유 카테고리 연결만 제거, 공유 상태 유지 (SQ-08)", async () => {
    const a = await signup("jiyoung");
    const b = await signup("minsu01");
    const bc = await insertCategory(b.userId, "업무");
    const sr = await insertShareRequest(a.userId, b.userId, "APPROVED");
    await insertShareCategory(sr, bc, b.userId);
    assert.equal((await remove(b.accessToken, bc)).status, 204);
    const src = await rows(
      "SELECT 1 FROM share_request_categories WHERE share_request_id = $1",
      [sr],
    );
    assert.equal(src.length, 0);
    const s = await rows(
      "SELECT status FROM share_requests WHERE share_request_id = $1",
      [sr],
    );
    assert.equal(s[0].status, "APPROVED");
  });

  test("C20 내 카테고리 삭제는 타인 일정에 영향 없음", async () => {
    const a = await signup("jiyoung");
    const b = await signup("minsu01");
    const bc = await insertCategory(b.userId, "업무");
    await insertSchedule(b.userId, bc);
    const ac = await insertCategory(a.userId, "헬스");
    assert.equal((await remove(a.accessToken, ac)).status, 204);
    assert.deepEqual(await scheduleCategories(b.userId), [bc]);
  });
});
