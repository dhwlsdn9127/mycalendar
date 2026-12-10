// 앱 골격: 보안 헤더, 오류 응답 형식, CORS(PR-35, PR-48, PR-49).
import assert from "node:assert/strict";
import { after, afterEach, describe, mock, test } from "node:test";
import request from "supertest";
import { app } from "../../src/app.ts";
import { config } from "../../src/config.ts";
import { AppError } from "../../src/lib/errors.ts";
import { logger } from "../../src/lib/logger.ts";
import { pool } from "../helpers.ts";

after(() => pool.end());
afterEach(() => mock.restoreAll());

describe("GET /health", () => {
  test("PR-35 200 {status:'ok'} + helmet 헤더", async () => {
    const res = await request(app).get("/health");
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { status: "ok", checks: { database: "up" } });
    assert.equal(res.headers["x-content-type-options"], "nosniff");
  });

  test("PR-52 DB 실패 → 503 {status:'down', database:'down'}, 오류 내용 비노출·로그엔 기록", async () => {
    mock.method(pool, "query", async () => {
      throw new Error("db-secret-detail");
    });
    const logError = mock.method(logger, "error", () => {});
    const res = await request(app).get("/health");
    assert.equal(res.status, 503);
    assert.deepEqual(res.body, {
      status: "down",
      checks: { database: "down" },
    });
    assert.ok(!res.text.includes("db-secret-detail"));
    assert.equal(logError.mock.callCount(), 1);
  });
});

describe("GET /docs", () => {
  test("Swagger UI가 인증 없이 열리고 현재 서버가 첫 서버다", async () => {
    const res = await request(app).get("/docs/").redirects(0);
    assert.equal(res.status, 200);
    assert.match(res.text, /swagger-ui/);
    const init = await request(app).get("/docs/swagger-ui-init.js");
    assert.equal(init.status, 200);
    assert.match(init.text, /"url": "\/"/);
  });
});

describe("오류 핸들러", () => {
  test("PR-48 예기치 못한 예외 → 500 고정 본문, 내부 정보 비노출, 서버 로그엔 stack", async () => {
    mock.method(pool, "query", async () => {
      throw new Error("boom-secret");
    });
    const logError = mock.method(logger, "error", () => {});
    const res = await request(app)
      .post("/v1/auth/login")
      .send({ loginId: "user01", password: "Passw0rd!x" });
    assert.equal(res.status, 500);
    assert.deepEqual(res.body, {
      error: { code: "INTERNAL_ERROR", message: "internal server error" },
    });
    assert.ok(!res.text.includes("boom-secret"));
    assert.ok(!res.text.includes("at "));
    assert.equal(logError.mock.callCount(), 1);
    const arg = logError.mock.calls[0].arguments[0] as { err: Error };
    assert.ok(arg.err.stack);
  });

  test("PR-48 AppError('FORBIDDEN') → 403, fields 키 없음", async () => {
    mock.method(pool, "query", async () => {
      throw new AppError("FORBIDDEN");
    });
    const res = await request(app)
      .post("/v1/auth/login")
      .send({ loginId: "user01", password: "Passw0rd!x" });
    assert.equal(res.status, 403);
    assert.equal(res.body.error.code, "FORBIDDEN");
    assert.ok(!("fields" in res.body.error));
  });
});

describe("요청 본문", () => {
  test("PR-48 깨진 JSON 본문 → 400 VALIDATION_FAILED, fields 없음", async () => {
    const res = await request(app)
      .post("/v1/x")
      .set("Content-Type", "application/json")
      .send("{bad");
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, "VALIDATION_FAILED");
    assert.ok(!("fields" in res.body.error));
  });
});

describe("CORS", () => {
  const preflight = (origin: string) =>
    request(app)
      .options("/v1/x")
      .set("Origin", origin)
      .set("Access-Control-Request-Method", "POST");

  test("PR-49 허용되지 않은 Origin → allow-origin 헤더 없음", async () => {
    const res = await preflight("https://evil.example");
    assert.equal(res.headers["access-control-allow-origin"], undefined);
  });

  test("PR-49 APP_ORIGIN → allow-origin 일치, credentials true", async () => {
    const res = await preflight(config.APP_ORIGIN);
    assert.equal(res.headers["access-control-allow-origin"], config.APP_ORIGIN);
    assert.equal(res.headers["access-control-allow-credentials"], "true");
  });
});
