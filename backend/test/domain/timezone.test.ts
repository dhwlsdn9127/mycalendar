// domain 날짜 계산은 서버 로컬 TZ와 무관해야 한다(PR-31, PR-35).
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, test } from "node:test";

const ROOT = new URL("../..", import.meta.url);
// eslint-disable-next-line no-restricted-properties
const env = { SystemRoot: process.env.SystemRoot, TZ: "America/New_York" };

describe("domain TZ 독립 (PR-35)", () => {
  test("TZ=America/New_York 가 실제로 적용된다", () => {
    const r = spawnSync(
      process.execPath,
      ["-e", "console.log(new Date(Date.UTC(2027,0,1)).getTimezoneOffset())"],
      { env, encoding: "utf8", timeout: 10000 },
    );
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout.trim(), "300");
  });

  test("TZ=America/New_York 에서 recurrence/period/progress 테스트가 통과한다", () => {
    const r = spawnSync(
      process.execPath,
      [
        "--test",
        "test/domain/recurrence.test.ts",
        "test/domain/period.test.ts",
        "test/domain/progress.test.ts",
      ],
      { cwd: ROOT, env, encoding: "utf8", timeout: 30000 },
    );
    assert.equal(r.status, 0, r.stdout + r.stderr);
  });
});
