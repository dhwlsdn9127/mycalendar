// 로그 마스킹(PR-48, NFR-04): 요청 로그와 서비스 로그에 비밀값·본문이 남지 않는다.
import assert from "node:assert/strict";
import { after, afterEach, beforeEach, describe, mock, test } from "node:test";
import request from "supertest";
import { app } from "../../src/app.ts";
import { config } from "../../src/config.ts";
import { logger } from "../../src/lib/logger.ts";
import { loginRateLimit } from "../../src/middleware/rateLimit.ts";
import { pool, refreshTokenFrom, resetDb, signup } from "../helpers.ts";

beforeEach(async () => {
  await resetDb();
  loginRateLimit.resetKey("127.0.0.1");
});
afterEach(() => mock.restoreAll());
after(() => pool.end());

describe("로그 점검", () => {
  test("PR-48 가입·로그인(성공·실패)·재발급·일정 CRUD·오류 응답의 로그에 비밀값과 본문이 없다", async () => {
    const lines: unknown[][] = [];
    for (const level of ["trace", "debug", "info", "warn", "error"] as const)
      mock.method(logger, level, (...args: unknown[]) => void lines.push(args));

    const password = "Zq9-secret-pw-77";
    const memo = "SECRET-MEMO-텍스트";
    const title = "SECRET-TITLE-텍스트";
    const { accessToken } = await signup("logger01", password);
    const failed = await request(app)
      .post("/v1/auth/login")
      .send({ loginId: "logger01", password: "wrong-pw-1234" });
    assert.equal(failed.status, 401);
    const login = await request(app)
      .post("/v1/auth/login")
      .send({ loginId: "logger01", password });
    assert.equal(login.status, 200);
    const refreshToken = refreshTokenFrom(login);
    const refreshed = await request(app)
      .post("/v1/auth/refresh")
      .set("Origin", config.APP_ORIGIN)
      .set("Cookie", `refresh_token=${refreshToken}`);
    assert.equal(refreshed.status, 200);
    const created = await request(app)
      .post("/v1/schedules")
      .set("Authorization", `Bearer ${accessToken}`)
      .send({
        title,
        memo,
        allDay: true,
        startDate: "2026-12-10",
        endDate: "2026-12-10",
      });
    assert.equal(created.status, 201);
    await request(app)
      .delete(`/v1/schedules/${created.body.scheduleId}`)
      .set("Authorization", `Bearer ${accessToken}`);
    await request(app)
      .get("/v1/me")
      .set("Authorization", "Bearer tampered.token.value");

    assert.ok(lines.length > 0);
    const out = JSON.stringify(lines);
    for (const secret of [
      password,
      "wrong-pw-1234",
      accessToken,
      refreshToken,
      refreshed.body.accessToken,
      "tampered.token.value",
      memo,
      title,
    ])
      assert.ok(
        !out.includes(secret),
        `로그에 비밀값이 있다: ${secret.slice(0, 6)}...`,
      );
    assert.ok(!/authorization|cookie|refreshToken|"password"/i.test(out));
  });
});
