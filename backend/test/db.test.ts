// withTransaction: 성공 시 커밋, 실패 시 롤백 후 재던짐(PR-32).
import assert from "node:assert/strict";
import { after, beforeEach, describe, test } from "node:test";
import { withTransaction } from "../src/db.ts";
import { pool, resetDb } from "./helpers.ts";

beforeEach(resetDb);
after(() => pool.end());

const INSERT =
  "INSERT INTO users (login_id, password_hash, name) VALUES ('tx01', 'x', 'tx01')";
async function userCount(): Promise<number> {
  const { rows } = await pool.query("SELECT count(*)::int AS n FROM users");
  return rows[0].n;
}

describe("withTransaction (PR-32)", () => {
  test("PR-32 콜백이 throw하면 원래 오류로 reject되고 변경은 롤백", async () => {
    const boom = new Error("boom");
    await assert.rejects(
      withTransaction(async (client) => {
        await client.query(INSERT);
        throw boom;
      }),
      (err) => err === boom,
    );
    assert.equal(await userCount(), 0);
  });

  test("PR-32 정상 완료하면 반환값을 그대로 주고 커밋", async () => {
    const result = await withTransaction(async (client) => {
      await client.query(INSERT);
      return 42;
    });
    assert.equal(result, 42);
    assert.equal(await userCount(), 1);
  });
});
