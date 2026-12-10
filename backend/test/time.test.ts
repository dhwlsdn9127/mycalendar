// nowKst는 서버 로컬 TZ와 무관하게 KST 날짜·시각을 반환한다(PR-25).
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, test } from "node:test";

const TIME_URL = new URL("../src/lib/time.ts", import.meta.url).href;
// 2026-12-31T15:30Z = KST 2027-01-01 00:30
const CODE = `
  Date.now = () => Date.UTC(2026, 11, 31, 15, 30);
  const { nowKst } = await import(${JSON.stringify(TIME_URL)});
  console.log(JSON.stringify({ off: new Date().getTimezoneOffset(), now: nowKst() }));
`;

function runIn(tz: string) {
  // eslint-disable-next-line no-restricted-properties
  const env = { SystemRoot: process.env.SystemRoot, TZ: tz };
  const r = spawnSync(process.execPath, ["--input-type=module", "-e", CODE], {
    env,
    encoding: "utf8",
    timeout: 10000,
  });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout) as {
    off: number;
    now: { date: string; time: string };
  };
}

describe("nowKst (PR-25)", () => {
  for (const tz of ["UTC", "America/New_York"]) {
    test(`PR-25 TZ=${tz} 에서도 KST 2027-01-01 00:30`, () => {
      const out = runIn(tz);
      assert.deepEqual(out.now, { date: "2027-01-01", time: "00:30" });
      if (tz === "UTC") assert.equal(out.off, 0); // TZ 설정이 실제로 적용됐는지 확인
    });
  }
});
