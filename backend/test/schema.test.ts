// 7-schema.sql 제약이 실제 PostgreSQL 18에서 기대대로 거부·허용하는지 확인한다(DB-04).
import assert from "node:assert/strict";
import { after, beforeEach, describe, test } from "node:test";
import {
  insertCategory,
  insertSchedule,
  insertShareRequest,
  insertUser,
  pool,
  resetDb,
} from "./helpers.ts";

beforeEach(resetDb);
after(() => pool.end());

/** 쿼리가 지정한 제약 위반으로 실패하는지 확인한다. */
async function rejectsWith(
  constraint: string,
  sql: string,
  params: unknown[] = [],
): Promise<void> {
  await assert.rejects(
    pool.query(sql, params),
    (err: { constraint?: string }) => {
      assert.equal(err.constraint, constraint);
      return true;
    },
  );
}

async function countRows(
  table: string,
  column: string,
  id: number,
): Promise<number> {
  const { rows } = await pool.query(
    `SELECT count(*)::int AS n FROM ${table} WHERE ${column} = $1`,
    [id],
  );
  return rows[0].n;
}

describe("거부 케이스", () => {
  test("login_id 형식(대문자·길이)", async () => {
    for (const loginId of ["Abcd", "abc", "ab-cd"]) {
      await rejectsWith(
        "users_login_id_ck",
        "INSERT INTO users (login_id, password_hash, name) VALUES ($1, 'x', 'n')",
        [loginId],
      );
    }
  });

  test("all_day와 시간의 짝", async () => {
    const u = await insertUser("user_a");
    const c = await insertCategory(u, "기본", true);
    const sql = `INSERT INTO schedules (owner_id, category_id, title, start_date, start_time, end_date, end_time, all_day)
                 VALUES ($1, $2, 't', '2026-12-10', $3, '2026-12-10', $4, $5)`;
    await rejectsWith("schedules_all_day_ck", sql, [
      u,
      c,
      "09:00",
      "10:00",
      true,
    ]);
    await rejectsWith("schedules_all_day_ck", sql, [u, c, null, null, false]);
    await rejectsWith("schedules_all_day_ck", sql, [
      u,
      c,
      "09:00",
      null,
      false,
    ]);
  });

  test("시작 > 종료는 거부, 시작 = 종료는 허용", async () => {
    const u = await insertUser("user_a");
    const c = await insertCategory(u, "기본", true);
    const sql = `INSERT INTO schedules (owner_id, category_id, title, start_date, start_time, end_date, end_time, all_day)
                 VALUES ($1, $2, 't', $3, $4, $5, $6, $7)`;
    await rejectsWith("schedules_start_date_end_date_ck", sql, [
      u,
      c,
      "2026-12-11",
      null,
      "2026-12-10",
      null,
      true,
    ]);
    await rejectsWith("schedules_start_date_end_date_ck", sql, [
      u,
      c,
      "2026-12-10",
      "10:00",
      "2026-12-10",
      "09:59",
      false,
    ]);
    await pool.query(sql, [
      u,
      c,
      "2026-12-10",
      "10:00",
      "2026-12-10",
      "10:00",
      false,
    ]);
  });

  test("decided_at과 상태의 짝", async () => {
    const a = await insertUser("user_a");
    const b = await insertUser("user_b");
    const sql = `INSERT INTO share_requests (requester_id, provider_id, message, status, decided_at, ended_at)
                 VALUES ($1, $2, 'm', $3, $4, $5)`;
    await rejectsWith("share_requests_decided_at_ck", sql, [
      a,
      b,
      "APPROVED",
      null,
      null,
    ]);
    await rejectsWith("share_requests_decided_at_ck", sql, [
      a,
      b,
      "REQUESTED",
      new Date(),
      null,
    ]);
  });

  test("token_hash는 32바이트", async () => {
    const u = await insertUser("user_a");
    await rejectsWith(
      "refresh_tokens_token_hash_ck",
      `INSERT INTO refresh_tokens (user_id, sid, token_hash, expires_at)
       VALUES ($1, gen_random_uuid(), $2, now() + interval '7 days')`,
      [u, Buffer.alloc(31)],
    );
  });

  test("남의 카테고리로 일정 삽입(복합 FK)", async () => {
    const a = await insertUser("user_a");
    const b = await insertUser("user_b");
    const bCat = await insertCategory(b, "기본", true);
    await rejectsWith(
      "schedules_category_id_owner_id_fk",
      `INSERT INTO schedules (owner_id, category_id, title, start_date, end_date, all_day)
       VALUES ($1, $2, 't', '2026-12-10', '2026-12-10', true)`,
      [a, bCat],
    );
  });

  test("남의 카테고리를 공유 카테고리로 연결(복합 FK)", async () => {
    const a = await insertUser("user_a");
    const b = await insertUser("user_b");
    const c = await insertUser("user_c");
    const cCat = await insertCategory(c, "기본", true);
    const sr = await insertShareRequest(a, b, "APPROVED");
    await rejectsWith(
      "share_request_categories_category_id_provider_id_fk",
      "INSERT INTO share_request_categories (share_request_id, category_id, provider_id) VALUES ($1, $2, $3)",
      [sr, cCat, b],
    );
  });

  test("일정이 남은 카테고리 삭제(RESTRICT)", async () => {
    const u = await insertUser("user_a");
    const c = await insertCategory(u, "업무");
    await insertSchedule(u, c);
    await rejectsWith(
      "schedules_category_id_owner_id_fk",
      "DELETE FROM categories WHERE category_id = $1",
      [c],
    );
  });
});

describe("부분 UNIQUE", () => {
  test("기본 카테고리는 소유자당 1개", async () => {
    const u = await insertUser("user_a");
    await insertCategory(u, "기본", true);
    await rejectsWith(
      "categories_owner_id_default_uq",
      "INSERT INTO categories (owner_id, name, is_default) VALUES ($1, '기본2', true)",
      [u],
    );
  });

  test("같은 사용자 안의 같은 이름 카테고리는 거부, 다른 사용자는 허용", async () => {
    const a = await insertUser("user_a");
    const b = await insertUser("user_b");
    await insertCategory(a, "업무");
    await rejectsWith(
      "categories_owner_id_name_uq",
      "INSERT INTO categories (owner_id, name) VALUES ($1, '업무')",
      [a],
    );
    await insertCategory(b, "업무");
  });

  test("쌍당 진행 중 공유 1개, 종료 뒤 재요청 허용", async () => {
    const a = await insertUser("user_a");
    const b = await insertUser("user_b");
    await insertShareRequest(a, b, "REJECTED");
    await insertShareRequest(a, b, "APPROVED");
    await rejectsWith(
      "share_requests_active_uq",
      "INSERT INTO share_requests (requester_id, provider_id, message, status) VALUES ($1, $2, 'm', 'REQUESTED')",
      [a, b],
    );
    await insertShareRequest(b, a, "REQUESTED"); // 방향이 다르면 별개 쌍
  });
});

describe("회원 탈퇴 삭제 순서", () => {
  /** 탈퇴 대상 B: 카테고리·일정·공유(양방향)·공유 카테고리·토큰을 모두 가진 상태를 만든다. */
  async function seedWithdrawal(): Promise<number> {
    const a = await insertUser("user_a");
    const b = await insertUser("user_b");
    const c = await insertUser("user_c");
    const bDefault = await insertCategory(b, "기본", true);
    const bWork = await insertCategory(b, "업무");
    await insertSchedule(b, bDefault);
    await insertSchedule(b, bWork);
    const sr = await insertShareRequest(a, b, "APPROVED");
    await pool.query(
      "INSERT INTO share_request_categories (share_request_id, category_id, provider_id) VALUES ($1, $2, $3)",
      [sr, bWork, b],
    );
    await insertShareRequest(b, c, "REQUESTED");
    await pool.query(
      `INSERT INTO refresh_tokens (user_id, sid, token_hash, expires_at)
       VALUES ($1, gen_random_uuid(), $2, now() + interval '7 days')`,
      [b, Buffer.alloc(32, 1)],
    );
    return b;
  }

  async function assertNoLeftovers(b: number): Promise<void> {
    assert.equal(await countRows("users", "user_id", b), 0);
    assert.equal(await countRows("schedules", "owner_id", b), 0);
    assert.equal(await countRows("categories", "owner_id", b), 0);
    assert.equal(
      await countRows("share_request_categories", "provider_id", b),
      0,
    );
    assert.equal(await countRows("refresh_tokens", "user_id", b), 0);
    const { rows } = await pool.query(
      "SELECT count(*)::int AS n FROM share_requests WHERE requester_id = $1 OR provider_id = $1",
      [b],
    );
    assert.equal(rows[0].n, 0);
  }

  test("일정 삭제 → 사용자 삭제가 성공하고 잔여 행이 없다", async () => {
    const b = await seedWithdrawal();
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("DELETE FROM schedules WHERE owner_id = $1", [b]);
      await client.query("DELETE FROM users WHERE user_id = $1", [b]);
      await client.query("COMMIT");
    } finally {
      client.release();
    }
    await assertNoLeftovers(b);
  });

  test("users만 바로 삭제해도 PG18에서 성공한다(기대값 고정)", async () => {
    // PG18.7 확인 결과: 성공. 실패하도록 바뀌면 BE-14는 '일정 먼저 삭제' 순서를 반드시 쓴다.
    const b = await seedWithdrawal();
    await pool.query("DELETE FROM users WHERE user_id = $1", [b]);
    await assertNoLeftovers(b);
  });
});
