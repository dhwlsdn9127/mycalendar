// 인가·가시성 통합 테스트: 목록·캘린더·상세 세 경로의 노출 (BE-13, BR-02·15·16·19, SC-10·13·19).
import assert from "node:assert/strict";
import { after, beforeEach, describe, test } from "node:test";
import request from "supertest";
import { app } from "../../src/app.ts";
import {
  defaultCategoryId,
  insertCategory,
  insertShareRequest,
  pool,
  resetDb,
  signup,
} from "../helpers.ts";

beforeEach(resetDb);
after(() => pool.end());

type User = Awaited<ReturnType<typeof signup>>;
type Action = "approve" | "reject" | "cancel" | "stop" | "unsubscribe";

const auth = (r: request.Test, token: string) =>
  r.set("Authorization", `Bearer ${token}`);
const act = (
  token: string,
  id: number,
  action: Action,
  categoryIds?: number[],
) =>
  auth(request(app).post(`/v1/share-requests/${id}/${action}`), token).send(
    categoryIds ? { categoryIds } : {},
  );
const post = (t: string, body: object) =>
  auth(request(app).post("/v1/schedules"), t).send(body);
const patch = (t: string, id: number, body: object) =>
  auth(request(app).patch(`/v1/schedules/${id}`), t).send(body);

// 일정은 2026-12 안에 고정한다.
const create = async (t: string, title: string, categoryId: number) => {
  const res = await post(t, {
    title,
    allDay: true,
    startDate: "2026-12-10",
    endDate: "2026-12-10",
    categoryId,
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.scheduleId as number;
};

// 세 경로 각각에서 이 일정이 보이는지(보이면 항목, 아니면 null)를 돌려준다.
async function visibleIn3(token: string, id: number) {
  const l = await auth(request(app).get("/v1/schedules"), token);
  const c = await auth(
    request(app).get("/v1/calendar/occurrences?from=2026-12-01&to=2026-12-31"),
    token,
  );
  const d = await auth(request(app).get(`/v1/schedules/${id}`), token);
  assert.equal(l.status, 200);
  assert.equal(c.status, 200);
  assert.ok([200, 404].includes(d.status), `상세 ${d.status}`);
  const find = (items: { scheduleId: number }[]) =>
    items.find((i) => i.scheduleId === id) ?? null;
  return {
    list: find(l.body.items),
    calendar: find(c.body.items),
    detail: d.status === 200 ? d.body : null,
    detailStatus: d.status,
  };
}
const assertHidden = async (token: string, id: number) => {
  const v = await visibleIn3(token, id);
  assert.equal(v.list, null, "목록에 노출");
  assert.equal(v.calendar, null, "캘린더에 노출");
  assert.equal(v.detailStatus, 404, "상세가 404가 아님");
};
const assertShown = async (token: string, id: number, providerId: number) => {
  const v = await visibleIn3(token, id);
  assert.equal(v.detailStatus, 200);
  for (const item of [v.list, v.calendar, v.detail]) {
    assert.ok(item, "세 경로 중 하나에 없음");
    assert.equal(item.providerId, providerId);
  }
};

// A→B 공유 요청(REQUESTED). B는 공유 'work'·비공유 'priv' 카테고리에 일정을 하나씩 둔다.
async function setup() {
  const a = await signup("alice");
  const b = await signup("bobby");
  const c = await signup("carol");
  const work = await insertCategory(b.userId, "업무");
  const priv = await insertCategory(b.userId, "개인");
  const sWork = await create(b.accessToken, "업무일정", work);
  const sPriv = await create(b.accessToken, "개인일정", priv);
  const reqId = await insertShareRequest(a.userId, b.userId);
  return { a, b, c, work, priv, sWork, sPriv, reqId };
}
const approve = async (b: User, id: number, cats: number[]) =>
  assert.equal((await act(b.accessToken, id, "approve", cats)).status, 200);

describe("인가·가시성 (세 경로)", () => {
  test("V1 REQUESTED는 아무것도 노출하지 않는다", async () => {
    const s = await setup();
    await assertHidden(s.a.accessToken, s.sWork);
    await assertHidden(s.a.accessToken, s.sPriv);
  });

  for (const [action, who, approved] of [
    ["reject", "b", false],
    ["cancel", "a", false],
    ["stop", "b", true],
    ["unsubscribe", "a", true],
  ] as const) {
    test(`V2 ${action} 직후 세 경로에서 사라진다`, async () => {
      const s = await setup();
      if (approved) {
        await approve(s.b, s.reqId, [s.work]);
        await assertShown(s.a.accessToken, s.sWork, s.b.userId);
      }
      const res = await act(s[who].accessToken, s.reqId, action);
      assert.equal(res.status, 200);
      await assertHidden(s.a.accessToken, s.sWork);
      await assertHidden(s.a.accessToken, s.sPriv);
    });
  }

  test("V3 APPROVED는 공유 카테고리 일정만 노출한다", async () => {
    const s = await setup();
    await approve(s.b, s.reqId, [s.work]);
    await assertShown(s.a.accessToken, s.sWork, s.b.userId);
    await assertHidden(s.a.accessToken, s.sPriv);
  });

  test("V4 단방향: B에게 A의 일정이 없다", async () => {
    const s = await setup();
    await approve(s.b, s.reqId, [s.work]);
    const aSchedule = await create(
      s.a.accessToken,
      "A일정",
      await defaultCategoryId(s.a.userId),
    );
    await assertHidden(s.b.accessToken, aSchedule);
  });

  test("V5 공유받은 일정의 수정·삭제·완료 변경은 403, 행 불변", async () => {
    const s = await setup();
    await approve(s.b, s.reqId, [s.work]);
    const row = async () =>
      (
        await pool.query("SELECT * FROM schedules WHERE schedule_id = $1", [
          s.sWork,
        ])
      ).rows;
    const before = await row();
    const t = s.a.accessToken;
    const res = [
      await patch(t, s.sWork, { title: "변조" }),
      await auth(request(app).delete(`/v1/schedules/${s.sWork}`), t),
      await auth(
        request(app).put(`/v1/schedules/${s.sWork}/completion`),
        t,
      ).send({ completed: true }),
    ];
    for (const r of res) {
      assert.equal(r.status, 403, JSON.stringify(r.body));
      assert.equal(r.body.error.code, "FORBIDDEN");
    }
    assert.deepEqual(await row(), before);
  });

  test("V6 새 카테고리·비공유로 옮긴 일정은 숨고, 공유로 옮기면 보인다", async () => {
    const s = await setup();
    await approve(s.b, s.reqId, [s.work]);
    const fresh = await insertCategory(s.b.userId, "신규");
    const sFresh = await create(s.b.accessToken, "신규일정", fresh);
    await assertHidden(s.a.accessToken, sFresh);

    const moved = await patch(s.b.accessToken, s.sWork, {
      categoryId: s.priv,
    });
    assert.equal(moved.status, 200, JSON.stringify(moved.body));
    await assertHidden(s.a.accessToken, s.sWork);

    const back = await patch(s.b.accessToken, s.sPriv, {
      categoryId: s.work,
    });
    assert.equal(back.status, 200, JSON.stringify(back.body));
    await assertShown(s.a.accessToken, s.sPriv, s.b.userId);
  });

  test("V7 무관한 C에게는 B 일정이 없다", async () => {
    const s = await setup();
    await approve(s.b, s.reqId, [s.work]);
    await assertHidden(s.c.accessToken, s.sWork);
    await assertHidden(s.c.accessToken, s.sPriv);
  });

  test("V8 재승인은 이번에 고른 카테고리만 노출한다", async () => {
    const s = await setup();
    await approve(s.b, s.reqId, [s.work]);
    assert.equal((await act(s.b.accessToken, s.reqId, "stop")).status, 200);
    const again = await request(app)
      .post("/v1/share-requests")
      .set("Authorization", `Bearer ${s.a.accessToken}`)
      .send({ providerLoginId: "bobby", message: "다시" });
    assert.equal(again.status, 201, JSON.stringify(again.body));
    await assertHidden(s.a.accessToken, s.sWork);
    await approve(s.b, again.body.shareRequestId, [s.priv]);
    await assertShown(s.a.accessToken, s.sPriv, s.b.userId);
    await assertHidden(s.a.accessToken, s.sWork);
  });
});
