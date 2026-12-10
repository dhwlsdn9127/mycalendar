// 공유 요청 API: 생성·목록(보낸/받은) (BE-11).
import assert from "node:assert/strict";
import { after, beforeEach, describe, test } from "node:test";
import request from "supertest";
import { app } from "../../src/app.ts";
import {
  insertCategory,
  insertShareCategory,
  insertShareRequest,
  insertUser,
  pool,
  resetDb,
  signup,
} from "../helpers.ts";

beforeEach(resetDb);
after(() => pool.end());

const KST = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+09:00$/;

const auth = (r: request.Test, token: string) =>
  r.set("Authorization", `Bearer ${token}`);
const post = (t: string, body: unknown) =>
  auth(request(app).post("/v1/share-requests"), t).send(body as object);
const list = (t: string, query = "") =>
  auth(request(app).get(`/v1/share-requests${query}`), t);

const rows = async (sql: string, params: unknown[] = []) =>
  (await pool.query(sql, params)).rows;
const countRequests = async () =>
  (await rows("SELECT 1 FROM share_requests")).length;

const setup = async () => ({
  a: await signup("jiyoung"),
  b: await signup("minsu01"),
});

const assertValidation = (res: request.Response, fields: object) => {
  assert.equal(res.status, 400);
  assert.equal(res.body.error.code, "VALIDATION_FAILED");
  assert.deepEqual(res.body.error.fields, fields);
};

const assertNoUser = (res: request.Response) => {
  assert.equal(res.status, 404);
  assert.equal(res.body.error.code, "TARGET_USER_NOT_FOUND");
};

describe("공유 요청 API", () => {
  test("S1 인증 없이 POST·GET → 401", async () => {
    for (const res of [
      await request(app).post("/v1/share-requests").send({}),
      await request(app).get("/v1/share-requests?box=sent"),
    ]) {
      assert.equal(res.status, 401);
      assert.equal(res.body.error.code, "AUTH_TOKEN_INVALID");
    }
  });

  test("S2 요청 생성 201, 응답 모양·KST 시각", async () => {
    const { a, b } = await setup();
    const res = await post(a.accessToken, {
      providerLoginId: "minsu01",
      message: "  같이 봐요 \n",
    });
    assert.equal(res.status, 201);
    const body = res.body;
    assert.deepEqual(body.requester, {
      userId: a.userId,
      loginId: "jiyoung",
      name: "jiyoung",
    });
    assert.deepEqual(body.provider, {
      userId: b.userId,
      loginId: "minsu01",
      name: "minsu01",
    });
    assert.equal(body.message, "같이 봐요");
    assert.equal(body.status, "REQUESTED");
    assert.equal(body.decidedAt, null);
    assert.equal(body.endedAt, null);
    assert.deepEqual(body.sharedCategories, []);
    assert.match(body.requestedAt, KST);
    const [r] = await rows(
      "SELECT requested_at, message FROM share_requests WHERE share_request_id = $1",
      [body.shareRequestId],
    );
    assert.equal(r.message, "같이 봐요");
    const diff = Math.abs(
      new Date(body.requestedAt).getTime() - r.requested_at.getTime(),
    );
    assert.ok(diff < 1000, `시각 차이 ${diff}ms`);
  });

  test("S3 자기 자신에게 요청 → 400 SHARE_SELF_REQUEST", async () => {
    const { a } = await setup();
    const res = await post(a.accessToken, {
      providerLoginId: "jiyoung",
      message: "나",
    });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, "SHARE_SELF_REQUEST");
    assert.equal(await countRequests(), 0);
  });

  test("S4 REQUESTED·APPROVED 상태에서 재요청 → 409 SHARE_ALREADY_ACTIVE", async () => {
    for (const status of ["REQUESTED", "APPROVED"]) {
      await resetDb();
      const { a: a2, b: b2 } = await setup();
      await insertShareRequest(a2.userId, b2.userId, status);
      const res = await post(a2.accessToken, {
        providerLoginId: "minsu01",
        message: "또",
      });
      assert.equal(res.status, 409);
      assert.equal(res.body.error.code, "SHARE_ALREADY_ACTIVE");
      assert.equal(await countRequests(), 1);
    }
  });

  for (const status of ["REJECTED", "CANCELED", "STOPPED", "UNSUBSCRIBED"]) {
    test(`S5 ${status} 뒤 재요청 → 201 (BR-21)`, async () => {
      const { a, b } = await setup();
      await insertShareRequest(a.userId, b.userId, status);
      const res = await post(a.accessToken, {
        providerLoginId: "minsu01",
        message: "다시",
      });
      assert.equal(res.status, 201);
      assert.equal(await countRequests(), 2);
    });
  }

  test("S6 A→B 진행 중에도 B→A 요청 가능", async () => {
    const { a, b } = await setup();
    await insertShareRequest(a.userId, b.userId);
    const res = await post(b.accessToken, {
      providerLoginId: "jiyoung",
      message: "맞공유",
    });
    assert.equal(res.status, 201);
  });

  const badMessage: [string, object, object][] = [
    [
      "공백·개행만",
      { providerLoginId: "minsu01", message: "  \n  " },
      { message: "REQUIRED" },
    ],
    ["누락", { providerLoginId: "minsu01" }, { message: "REQUIRED" }],
    ["빈 본문", {}, { providerLoginId: "REQUIRED", message: "REQUIRED" }],
    [
      "201자",
      { providerLoginId: "minsu01", message: "a".repeat(201) },
      { message: "TOO_LONG" },
    ],
  ];
  for (const [title, body, fields] of badMessage) {
    test(`S7·S9 ${title} → 400`, async () => {
      const { a } = await setup();
      assertValidation(await post(a.accessToken, body), fields);
      assert.equal(await countRequests(), 0);
    });
  }

  test("S8 줄바꿈 포함 200 코드 포인트 → 201", async () => {
    const { a } = await setup();
    const message = "😀\n".repeat(99) + "😀😀";
    assert.equal([...message].length, 200);
    const res = await post(a.accessToken, {
      providerLoginId: "minsu01",
      message,
    });
    assert.equal(res.status, 201);
    const [r] = await rows(
      "SELECT char_length(message) AS n FROM share_requests",
    );
    assert.equal(Number(r.n), 200);
  });

  test("S10 앞뒤 공백 + 200자 → 201", async () => {
    const { a } = await setup();
    const res = await post(a.accessToken, {
      providerLoginId: "minsu01",
      message: "  " + "a".repeat(200) + "\n  ",
    });
    assert.equal(res.status, 201);
    assert.equal(res.body.message, "a".repeat(200));
  });

  test("S11 없는 loginId → 404 TARGET_USER_NOT_FOUND", async () => {
    const { a } = await setup();
    assertNoUser(
      await post(a.accessToken, { providerLoginId: "nobody", message: "hi" }),
    );
  });

  test("S12 loginId 대소문자 구분 (Q-16)", async () => {
    const { a } = await setup();
    for (const providerLoginId of ["MINSU01", "Minsu01"]) {
      assertNoUser(
        await post(a.accessToken, { providerLoginId, message: "hi" }),
      );
    }
    assert.equal(await countRequests(), 0);
  });

  test("S13 대문자 본인 loginId는 자기 요청이 아니라 404", async () => {
    const { a } = await setup();
    assertNoUser(
      await post(a.accessToken, { providerLoginId: "JIYOUNG", message: "hi" }),
    );
  });

  test("S14 보낸·받은 목록 분리 (완료 조건 3)", async () => {
    const { a, b } = await setup();
    const c = await signup("third01");
    const created = await post(a.accessToken, {
      providerLoginId: "minsu01",
      message: "hi",
    });
    const sent = await list(a.accessToken, "?box=sent");
    assert.equal(sent.status, 200);
    assert.deepEqual(sent.body, { items: [created.body] });
    assert.deepEqual((await list(a.accessToken, "?box=received")).body, {
      items: [],
    });
    assert.deepEqual((await list(b.accessToken, "?box=received")).body, {
      items: [created.body],
    });
    assert.deepEqual((await list(b.accessToken, "?box=sent")).body, {
      items: [],
    });
    for (const box of ["sent", "received"]) {
      assert.deepEqual((await list(c.accessToken, `?box=${box}`)).body, {
        items: [],
      });
    }
  });

  test("S15 요청 시각 내림차순, box별 대상만", async () => {
    const { a, b } = await setup();
    const c = await insertUser("third01");
    const d = await insertUser("fourth01");
    const ab = await insertShareRequest(a.userId, b.userId);
    const ac = await insertShareRequest(a.userId, c);
    const da = await insertShareRequest(d, a.userId);
    const times: [number, string][] = [
      [ab, "2026-12-01T00:00:00Z"],
      [ac, "2026-12-02T00:00:00Z"],
      [da, "2026-12-03T00:00:00Z"],
    ];
    for (const [id, t] of times) {
      await pool.query(
        "UPDATE share_requests SET requested_at = $2 WHERE share_request_id = $1",
        [id, t],
      );
    }
    const sent = await list(a.accessToken, "?box=sent");
    assert.deepEqual(
      sent.body.items.map((i: { shareRequestId: number }) => i.shareRequestId),
      [ac, ab],
    );
    const received = await list(a.accessToken, "?box=received");
    assert.deepEqual(
      received.body.items.map(
        (i: { shareRequestId: number }) => i.shareRequestId,
      ),
      [da],
    );
  });

  test("S16 UTC 시각을 +09:00으로 표기", async () => {
    const { a, b } = await setup();
    const id = await insertShareRequest(a.userId, b.userId);
    await pool.query(
      "UPDATE share_requests SET requested_at = '2026-12-07T15:30:00Z' WHERE share_request_id = $1",
      [id],
    );
    const res = await list(a.accessToken, "?box=sent");
    assert.equal(res.body.items[0].requestedAt, "2026-12-08T00:30:00+09:00");
  });

  test("S17 APPROVED는 공유 카테고리를 id순으로 포함", async () => {
    const { a, b } = await setup();
    const c1 = await insertCategory(b.userId, "업무");
    const c2 = await insertCategory(b.userId, "운동");
    const id = await insertShareRequest(a.userId, b.userId, "APPROVED");
    await pool.query(
      "UPDATE share_requests SET decided_at = '2026-12-08T00:00:00Z' WHERE share_request_id = $1",
      [id],
    );
    await insertShareCategory(id, c2, b.userId);
    await insertShareCategory(id, c1, b.userId);
    const [item] = (await list(a.accessToken, "?box=sent")).body.items;
    assert.equal(item.status, "APPROVED");
    assert.equal(item.decidedAt, "2026-12-08T09:00:00+09:00");
    assert.equal(item.endedAt, null);
    assert.deepEqual(item.sharedCategories, [
      { categoryId: c1, name: "업무" },
      { categoryId: c2, name: "운동" },
    ]);
  });

  test("S18 STOPPED는 연결 행이 남아도 sharedCategories 빈 배열", async () => {
    const { a, b } = await setup();
    const c1 = await insertCategory(b.userId, "업무");
    const id = await insertShareRequest(a.userId, b.userId, "STOPPED");
    await insertShareCategory(id, c1, b.userId);
    const [item] = (await list(b.accessToken, "?box=received")).body.items;
    assert.deepEqual(item.sharedCategories, []);
    assert.match(item.endedAt, KST);
  });

  test("S19 box 누락·허용 밖 값 → 400", async () => {
    const { a } = await setup();
    assertValidation(await list(a.accessToken), { box: "REQUIRED" });
    assertValidation(await list(a.accessToken, "?box=all"), {
      box: "INVALID_FORMAT",
    });
  });

  test("S20 응답에 비밀·내부 필드 없음", async () => {
    const { a } = await setup();
    const created = await post(a.accessToken, {
      providerLoginId: "minsu01",
      message: "hi",
    });
    const text = JSON.stringify([
      created.body,
      (await list(a.accessToken, "?box=sent")).body,
    ]);
    for (const k of ["password_hash", "passwordHash", "isTest", "is_test"]) {
      assert.ok(!text.includes(k), k);
    }
  });
});
