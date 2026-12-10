// 환경변수 검증(PR-40~42): config.ts를 자식 프로세스로 실행해 종료 코드와 stderr를 확인한다.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, test } from "node:test";
import { config } from "../src/config.ts";

const CONFIG_PATH = fileURLToPath(new URL("../src/config.ts", import.meta.url));
const VALID: Record<string, string> = {
  DATABASE_URL: config.DATABASE_URL,
  JWT_ACCESS_SECRET: config.JWT_ACCESS_SECRET,
  APP_ORIGIN: config.APP_ORIGIN,
  PORT: String(config.PORT),
};

function run(overrides: Record<string, string | undefined>) {
  // Windows에서 node 실행에 필요한 키만 넘긴다.
  // eslint-disable-next-line no-restricted-properties
  const env = { SystemRoot: process.env.SystemRoot, ...VALID, ...overrides };
  return spawnSync(process.execPath, [CONFIG_PATH], {
    env,
    encoding: "utf8",
    timeout: 10000,
  });
}

describe("config 환경변수 검증 (PR-40~42)", () => {
  test("PR-40 정상 env → 종료 코드 0", () => {
    assert.equal(run({}).status, 0);
  });

  for (const key of Object.keys(VALID)) {
    test(`PR-40 ${key} 누락 → 비정상 종료, stderr에 키 이름`, () => {
      const r = run({ [key]: undefined });
      assert.notEqual(r.status, 0);
      assert.match(r.stderr, new RegExp(key));
    });
  }

  test("PR-41 비밀 31바이트 → 비정상 종료, 값은 stderr에 없음", () => {
    const secret = "s".repeat(31);
    const r = run({ JWT_ACCESS_SECRET: secret });
    assert.notEqual(r.status, 0);
    assert.ok(!r.stderr.includes(secret));
  });

  test("PR-41 비밀 32바이트 → 정상", () => {
    assert.equal(run({ JWT_ACCESS_SECRET: "s".repeat(32) }).status, 0);
  });

  test("PR-41 비밀은 문자 수가 아니라 UTF-8 바이트로 센다(한글 11자=33바이트 OK, 10자=30바이트 거부)", () => {
    assert.equal(run({ JWT_ACCESS_SECRET: "가".repeat(11) }).status, 0);
    assert.notEqual(run({ JWT_ACCESS_SECRET: "가".repeat(10) }).status, 0);
  });

  for (const origin of ["http://localhost:5173/", "abc"]) {
    test(`PR-42 APP_ORIGIN=${origin} → 비정상 종료`, () => {
      assert.notEqual(run({ APP_ORIGIN: origin }).status, 0);
    });
  }

  for (const port of ["abc", "0", "70000"]) {
    test(`PR-42 PORT=${port} → 비정상 종료`, () => {
      assert.notEqual(run({ PORT: port }).status, 0);
    });
  }

  test("PR-42 DATABASE_URL이 postgres 스킴이 아니면 비정상 종료", () => {
    assert.notEqual(run({ DATABASE_URL: "http://x" }).status, 0);
  });
});
