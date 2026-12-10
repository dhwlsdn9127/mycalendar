// 공유 요청 상태 전이 API: 승인·거절·취소·중지·구독 해제 (BE-12).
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

const KST = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+09:00$/;
const ACTIONS = ["approve", "reject", "cancel", "stop", "unsubscribe"] as const;
type Action = (typeof ACTIONS)[number];

const act = (
  token: string | null,
  id: number | string,
  action: Action,
  body?: object,
) => {
  const r = request(app).post(`/v1/share-requests/${id}/${action}`);
  if (token) r.set("Authorization", `Bearer ${token}`);
  return body ? r.send(body) : r;
};

const rows = async (sql: string, params: unknown[] = []) =>
  (await pool.query(sql, params)).rows;
const snap = async (id: number) => ({
  req: await rows("SELECT * FROM share_requests WHERE share_request_id = $1", [
    id,
  ]),
  src: await rows(
    "SELECT * FROM share_request_categories WHERE share_request_id = $1 ORDER BY category_id",
    [id],
  ),
});

const setup = async () => {
  const a = await signup("jiyoung");
  const b = await signup("minsu01");
  const c = await signup("third01");
  return { a, b, c, bCat: await defaultCategoryId(b.userId) };
};

const assertErr = (res: request.Response, status: number, code: string) => {
  assert.equal(res.status, status);
  assert.equal(res.body.error.code, code);
};

// 동작의 정당한 주체 (A=요청자, B=제공자)
const ACTOR: Record<Action, "a" | "b"> = {
  approve: "b",
  reject: "b",
  cancel: "a",
  stop: "b",
  unsubscribe: "a",
};

// 새 DB에서 API만으로 동작을 수행한다. stop·unsubscribe는 먼저 승인한다.
async function runFlow(action: Action) {
  await resetDb();
  const s = await setup();
  const id = await insertShareRequest(s.a.userId, s.b.userId);
  const body = { categoryIds: [s.bCat] };
  if (action === "stop" || action === "unsubscribe") {
    assert.equal((await act(s.b.accessToken, id, "approve", body)).status, 200);
  }
  const res = await act(
    s[ACTOR[action]].accessToken,
    id,
    action,
    action === "approve" ? body : undefined,
  );
  return { ...s, id, res };
}

describe("공유 요청 상태 전이 API", () => {
  test("T1 인증 없이 다섯 동작 → 401", async () => {
    for (const action of ACTIONS) {
      assertErr(await act(null, 1, action), 401, "AUTH_TOKEN_INVALID");
    }
  });

  test("T2 승인 200, 카테고리 연결, 받은 목록과 동일 (FR-13)", async () => {
    const { a, b } = await setup();
    const c1 = await defaultCategoryId(b.userId);
    const c2 = await insertCategory(b.userId, "운동");
    const id = await insertShareRequest(a.userId, b.userId);
    const res = await act(b.accessToken, id, "approve", {
      categoryIds: [c2, c1],
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.shareRequestId, id);
    assert.equal(res.body.status, "APPROVED");
    assert.match(res.body.decidedAt, KST);
    assert.equal(res.body.endedAt, null);
    assert.deepEqual(
      res.body.sharedCategories.map(
        (c: { categoryId: number }) => c.categoryId,
      ),
      [c1, c2],
    );
    const { src } = await snap(id);
    assert.equal(src.length, 2);
    const received = await request(app)
      .get("/v1/share-requests?box=received")
      .set("Authorization", `Bearer ${b.accessToken}`);
    assert.deepEqual(received.body.items, [res.body]);
  });

  test("T3 거절 200, decided_at = ended_at", async () => {
    const { a, b } = await setup();
    const id = await insertShareRequest(a.userId, b.userId);
    const res = await act(b.accessToken, id, "reject");
    assert.equal(res.status, 200);
    assert.equal(res.body.status, "REJECTED");
    const [r] = (await snap(id)).req;
    assert.ok(r.decided_at);
    assert.deepEqual(r.decided_at, r.ended_at);
  });

  test("T4 취소 200, decidedAt null, endedAt 채움", async () => {
    const { a, b } = await setup();
    const id = await insertShareRequest(a.userId, b.userId);
    const res = await act(a.accessToken, id, "cancel");
    assert.equal(res.status, 200);
    assert.equal(res.body.status, "CANCELED");
    assert.equal(res.body.decidedAt, null);
    assert.match(res.body.endedAt, KST);
    const [r] = (await snap(id)).req;
    assert.equal(r.decided_at, null);
    assert.ok(r.ended_at);
  });

  for (const [action, who, status] of [
    ["stop", "b", "STOPPED"],
    ["unsubscribe", "a", "UNSUBSCRIBED"],
  ] as const) {
    test(`T5·T6 ${action} → ${status}, decided_at 유지, src 이력 유지`, async () => {
      const s = await setup();
      const id = await insertShareRequest(s.a.userId, s.b.userId, "APPROVED");
      await rows(
        "UPDATE share_requests SET decided_at = '2026-01-01T00:00:00Z' WHERE share_request_id = $1",
        [id],
      );
      await insertShareCategory(id, s.bCat, s.b.userId);
      const res = await act(s[who].accessToken, id, action);
      assert.equal(res.status, 200);
      assert.equal(res.body.status, status);
      assert.match(res.body.endedAt, KST);
      assert.deepEqual(res.body.sharedCategories, []);
      const { req, src } = await snap(id);
      assert.equal(req[0].decided_at.toISOString(), "2026-01-01T00:00:00.000Z");
      assert.ok(req[0].ended_at);
      assert.equal(src.length, 1);
    });
  }

  test("T7 잘못된 주체 → 403 FORBIDDEN, 상태 불변", async () => {
    const { a, b, bCat } = await setup();
    const cases: [string, "a" | "b", Action, object | undefined][] = [
      ["REQUESTED", "a", "approve", { categoryIds: [bCat] }],
      ["REQUESTED", "a", "reject", undefined],
      ["REQUESTED", "b", "cancel", undefined],
      ["APPROVED", "a", "stop", undefined],
      ["APPROVED", "b", "unsubscribe", undefined],
    ];
    for (const [status, who, action, body] of cases) {
      await rows("DELETE FROM share_requests");
      const id = await insertShareRequest(a.userId, b.userId, status);
      const before = await snap(id);
      const res = await act({ a, b }[who].accessToken, id, action, body);
      assertErr(res, 403, "FORBIDDEN");
      assert.deepEqual(await snap(id), before);
    }
  });

  test("T8 종료 상태에서 모든 동작·당사자 → 409, 불변", async () => {
    const { a, b, bCat } = await setup();
    for (const status of ["REJECTED", "CANCELED", "STOPPED", "UNSUBSCRIBED"]) {
      await rows("DELETE FROM share_requests");
      const id = await insertShareRequest(a.userId, b.userId, status);
      await insertShareCategory(id, bCat, b.userId);
      const before = await snap(id);
      for (const action of ACTIONS) {
        for (const u of [a, b]) {
          const body =
            action === "approve" ? { categoryIds: [bCat] } : undefined;
          assertErr(
            await act(u.accessToken, id, action, body),
            409,
            "SHARE_INVALID_STATE",
          );
        }
      }
      assert.deepEqual(await snap(id), before);
    }
  });

  test("T9 상태가 맞지 않는 동작 → 409", async () => {
    const { a, b, bCat } = await setup();
    const cases: [string, "a" | "b", Action][] = [
      ["APPROVED", "b", "approve"],
      ["APPROVED", "b", "reject"],
      ["APPROVED", "a", "cancel"],
      ["REQUESTED", "b", "stop"],
      ["REQUESTED", "a", "unsubscribe"],
    ];
    for (const [status, who, action] of cases) {
      await rows("DELETE FROM share_requests");
      const id = await insertShareRequest(a.userId, b.userId, status);
      const before = await snap(id);
      const body = action === "approve" ? { categoryIds: [bCat] } : undefined;
      const res = await act({ a, b }[who].accessToken, id, action, body);
      assertErr(res, 409, "SHARE_INVALID_STATE");
      assert.deepEqual(await snap(id), before);
    }
  });

  test("T10 같은 승인 두 번 → 두 번째 409", async () => {
    const { a, b, bCat } = await setup();
    const id = await insertShareRequest(a.userId, b.userId);
    const body = { categoryIds: [bCat] };
    assert.equal((await act(b.accessToken, id, "approve", body)).status, 200);
    assertErr(
      await act(b.accessToken, id, "approve", body),
      409,
      "SHARE_INVALID_STATE",
    );
  });

  test("T11 제3자·없는 id → 404 SHARE_REQUEST_NOT_FOUND, 불변", async () => {
    const { a, b, c, bCat } = await setup();
    const id = await insertShareRequest(a.userId, b.userId);
    const before = await snap(id);
    const body = { categoryIds: [bCat] };
    for (const action of ACTIONS) {
      const b2 = action === "approve" ? body : undefined;
      assertErr(
        await act(c.accessToken, id, action, b2),
        404,
        "SHARE_REQUEST_NOT_FOUND",
      );
      assertErr(
        await act(a.accessToken, 999999, action, b2),
        404,
        "SHARE_REQUEST_NOT_FOUND",
      );
    }
    assert.deepEqual(await snap(id), before);
  });

  test("T12 형식이 틀린 경로 id → 404", async () => {
    const { a, bCat } = await setup();
    for (const bad of ["abc", "0", "-1", "1.5", "1".repeat(20)]) {
      for (const action of ACTIONS) {
        const body = action === "approve" ? { categoryIds: [bCat] } : undefined;
        assertErr(
          await act(a.accessToken, bad, action, body),
          404,
          "SHARE_REQUEST_NOT_FOUND",
        );
      }
    }
  });

  test("T13 categoryIds 누락·null·빈 배열 → 400 REQUIRED", async () => {
    const { a, b } = await setup();
    const id = await insertShareRequest(a.userId, b.userId);
    for (const body of [{}, { categoryIds: null }, { categoryIds: [] }]) {
      const res = await act(b.accessToken, id, "approve", body);
      assertErr(res, 400, "VALIDATION_FAILED");
      assert.deepEqual(res.body.error.fields, { categoryIds: "REQUIRED" });
    }
    const { req, src } = await snap(id);
    assert.equal(req[0].status, "REQUESTED");
    assert.equal(src.length, 0);
  });

  test("T14 categoryIds 형식 오류 → 400 INVALID_FORMAT", async () => {
    const { a, b, bCat } = await setup();
    const id = await insertShareRequest(a.userId, b.userId);
    const bad = ["7", ["7"], [0], [-1], [1.5], [null], [2 ** 53], [bCat, bCat]];
    for (const categoryIds of bad) {
      const res = await act(b.accessToken, id, "approve", { categoryIds });
      assertErr(res, 400, "VALIDATION_FAILED");
      assert.deepEqual(
        res.body.error.fields,
        { categoryIds: "INVALID_FORMAT" },
        JSON.stringify(categoryIds),
      );
    }
    assert.equal((await snap(id)).src.length, 0);
  });

  test("T15 남의·없는 카테고리 → 404 CATEGORY_NOT_FOUND, 전체 롤백", async () => {
    const { a, b, bCat } = await setup();
    const aCat = await defaultCategoryId(a.userId);
    const id = await insertShareRequest(a.userId, b.userId);
    for (const categoryIds of [[aCat], [999999], [bCat, aCat]]) {
      assertErr(
        await act(b.accessToken, id, "approve", { categoryIds }),
        404,
        "CATEGORY_NOT_FOUND",
      );
      const { req, src } = await snap(id);
      assert.equal(req[0].status, "REQUESTED");
      assert.equal(req[0].decided_at, null);
      assert.equal(src.length, 0);
    }
  });

  test("T16 승인·취소 동시 요청 → 정확히 하나만 성공", async () => {
    const { a, b, bCat } = await setup();
    for (let i = 0; i < 5; i++) {
      await rows("DELETE FROM share_requests");
      const id = await insertShareRequest(a.userId, b.userId);
      const [r1, r2] = await Promise.all([
        act(b.accessToken, id, "approve", { categoryIds: [bCat] }),
        act(a.accessToken, id, "cancel"),
      ]);
      assert.deepEqual([r1.status, r2.status].sort(), [200, 409]);
      const { req, src } = await snap(id);
      if (r1.status === 200) {
        assert.equal(req[0].status, "APPROVED");
        assert.equal(req[0].ended_at, null);
        assert.equal(src.length, 1);
      } else {
        assert.equal(req[0].status, "CANCELED");
        assert.equal(req[0].decided_at, null);
        assert.ok(req[0].ended_at);
        assert.equal(src.length, 0);
      }
    }
  });

  test("T17 행 잠금 대기 중 승인 → 취소가 커밋되면 409, src 0", async () => {
    const { a, b, bCat } = await setup();
    const id = await insertShareRequest(a.userId, b.userId);
    const client = await pool.connect();
    let pending: Promise<request.Response> | undefined;
    try {
      await client.query("BEGIN");
      await client.query(
        "UPDATE share_requests SET status = 'CANCELED', ended_at = now() WHERE share_request_id = $1",
        [id],
      );
      pending = Promise.resolve(
        act(b.accessToken, id, "approve", { categoryIds: [bCat] }),
      );
      const deadline = Date.now() + 2000;
      let waiting = false;
      while (!waiting && Date.now() < deadline) {
        waiting =
          (
            await rows(
              "SELECT 1 FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND pid <> $1",
              [(await client.query("SELECT pg_backend_pid() AS p")).rows[0].p],
            )
          ).length > 0;
        if (!waiting) await new Promise((r) => setTimeout(r, 20));
      }
      assert.ok(waiting, "승인 요청이 잠금 대기 상태가 되지 않았다");
      await client.query("COMMIT");
    } finally {
      await client.query("ROLLBACK").catch(() => {});
      client.release();
    }
    const res = await pending;
    assertErr(res, 409, "SHARE_INVALID_STATE");
    const { req, src } = await snap(id);
    assert.equal(req[0].status, "CANCELED");
    assert.equal(src.length, 0);
  });

  for (const action of ["reject", "cancel", "stop", "unsubscribe"] as const) {
    test(`T18 ${action} 뒤 재요청 → 201 (BR-21)`, async () => {
      const { a, res } = await runFlow(action);
      assert.equal(res.status, 200);
      const again = await request(app)
        .post("/v1/share-requests")
        .set("Authorization", `Bearer ${a.accessToken}`)
        .send({ providerLoginId: "minsu01", message: "다시 요청" });
      assert.equal(again.status, 201);
    });
  }

  for (const action of ACTIONS) {
    test(`T19 ${action} 응답에 민감 필드 없음`, async () => {
      const { res } = await runFlow(action);
      assert.equal(res.status, 200);
      assert.doesNotMatch(JSON.stringify(res.body), /password|isTest|is_test/i);
    });
  }
});
