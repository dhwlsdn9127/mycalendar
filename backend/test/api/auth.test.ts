// 인증 API: 회원가입·로그인·리프레시·로그아웃·인증 미들웨어·GET /me (BE-05, BE-06).
import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { after, afterEach, beforeEach, describe, mock, test } from "node:test";
import { SignJWT, UnsecuredJWT, decodeJwt, decodeProtectedHeader } from "jose";
import request from "supertest";
import { app } from "../../src/app.ts";
import { config } from "../../src/config.ts";
import { logger } from "../../src/lib/logger.ts";
import { loginRateLimit } from "../../src/middleware/rateLimit.ts";
import { pool, refreshTokenFrom, resetDb, signup } from "../helpers.ts";

beforeEach(resetDb);
beforeEach(() => loginRateLimit.resetKey("127.0.0.1"));
afterEach(() => mock.restoreAll());
after(() => pool.end());

const sha256 = (s: string) => createHash("sha256").update(s).digest();
const key = new TextEncoder().encode(config.JWT_ACCESS_SECRET);

const login = (loginId: string, password: string) =>
  request(app).post("/v1/auth/login").send({ loginId, password });

const refresh = (rt?: string, origin: string | null = config.APP_ORIGIN) => {
  const req = request(app).post("/v1/auth/refresh");
  if (origin !== null) req.set("Origin", origin);
  if (rt !== undefined) req.set("Cookie", `refresh_token=${rt}`);
  return req;
};

const me = (token: string) =>
  request(app).get("/v1/me").set("Authorization", `Bearer ${token}`);

const cookieOf = (res: request.Response): string =>
  [res.headers["set-cookie"] ?? []]
    .flat()
    .find((c) => c.startsWith("refresh_token=")) as string;

const count = async (table: string): Promise<number> =>
  Number((await pool.query(`SELECT count(*) FROM ${table}`)).rows[0].count);

const validBody = { loginId: "minsu01", password: "password123", name: "민수" };

const assertTokenBody = (body: unknown) => {
  assert.deepEqual(body, {
    accessToken: (body as { accessToken: string }).accessToken,
    tokenType: "Bearer",
    expiresIn: 900,
  });
  assert.equal(typeof (body as { accessToken: unknown }).accessToken, "string");
};

const assertRefreshCookie = (res: request.Response) => {
  const attrs = cookieOf(res).split("; ");
  assert.match(attrs[0], /^refresh_token=[A-Za-z0-9_-]{43}$/);
  for (const a of [
    "HttpOnly",
    "Secure",
    "SameSite=Lax",
    "Path=/v1/auth/refresh",
    "Max-Age=604800",
  ]) {
    assert.ok(attrs.includes(a), `${a} 없음: ${attrs.join("; ")}`);
  }
  assert.ok(!attrs.some((a) => /^domain=/i.test(a)));
};

describe("POST /v1/auth/signup", () => {
  test("#1 FR-01 정상 → 201, 토큰 본문, 기본 카테고리·RT 해시 저장", async () => {
    const res = await request(app)
      .post("/v1/auth/signup")
      .send({ ...validBody, name: "  민수  " });
    assert.equal(res.status, 201);
    assert.deepEqual(Object.keys(res.body).sort(), [
      "accessToken",
      "expiresIn",
      "tokenType",
    ]);
    assertTokenBody(res.body);

    const user = await pool.query("SELECT user_id, name FROM users");
    assert.equal(user.rowCount, 1);
    assert.equal(user.rows[0].name, "민수");
    const cats = await pool.query(
      "SELECT name, is_default FROM categories WHERE owner_id = $1",
      [user.rows[0].user_id],
    );
    assert.deepEqual(cats.rows, [{ name: "기본", is_default: true }]);
    const rts = await pool.query("SELECT token_hash FROM refresh_tokens");
    assert.equal(rts.rowCount, 1);
    assert.ok(rts.rows[0].token_hash.equals(sha256(refreshTokenFrom(res))));
  });

  test("#2 BR-26 같은 loginId 재가입 → 409 LOGIN_ID_TAKEN, 행 수 불변", async () => {
    await signup("minsu01");
    const before = [await count("users"), await count("categories")];
    const res = await request(app).post("/v1/auth/signup").send(validBody);
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, "LOGIN_ID_TAKEN");
    assert.deepEqual(before, [await count("users"), await count("categories")]);
  });

  const invalid: [string, object, Record<string, string>][] = [
    [
      "빈 본문",
      {},
      { loginId: "REQUIRED", password: "REQUIRED", name: "REQUIRED" },
    ],
    ["loginId 3자", { loginId: "abc" }, { loginId: "TOO_SHORT" }],
    ["loginId 21자", { loginId: "a".repeat(21) }, { loginId: "TOO_LONG" }],
    ["loginId 대문자", { loginId: "Minsu01" }, { loginId: "INVALID_FORMAT" }],
    ["loginId 하이픈", { loginId: "min-su" }, { loginId: "INVALID_FORMAT" }],
    ["loginId 숫자 타입", { loginId: 123 }, { loginId: "INVALID_FORMAT" }],
    ["password 7자", { password: "abcde12" }, { password: "TOO_SHORT" }],
    [
      "password 65자",
      { password: "a".repeat(64) + "1" },
      { password: "TOO_LONG" },
    ],
    [
      "password 숫자 없음",
      { password: "abcdefgh" },
      { password: "INVALID_FORMAT" },
    ],
    [
      "password 영문 없음",
      { password: "12345678" },
      { password: "INVALID_FORMAT" },
    ],
    ["name 공백만", { name: "   " }, { name: "REQUIRED" }],
    ["name 31자", { name: "a".repeat(31) }, { name: "TOO_LONG" }],
    ["name 이모지 31자", { name: "😀".repeat(31) }, { name: "TOO_LONG" }],
  ];
  for (const [title, patch, fields] of invalid) {
    test(`#3 PR-25·46 ${title} → 400 VALIDATION_FAILED`, async () => {
      const body = Object.keys(patch).length ? { ...validBody, ...patch } : {};
      const res = await request(app).post("/v1/auth/signup").send(body);
      assert.equal(res.status, 400);
      assert.equal(res.body.error.code, "VALIDATION_FAILED");
      assert.deepEqual(res.body.error.fields, fields);
    });
  }

  const boundary: [string, object][] = [
    ["loginId 4자", { loginId: "abcd" }],
    ["loginId 20자", { loginId: "a".repeat(20) }],
    ["password 8자", { password: "abcdef12" }],
    ["password 64자", { password: "a".repeat(63) + "1" }],
    ["password 앞 공백 포함", { password: " abc1234" }],
    ["name 이모지 30자", { name: "😀".repeat(30) }],
    ["추가 필드", { isTest: true }],
  ];
  for (const [title, patch] of boundary) {
    test(`#4 PR-46 경계 ${title} → 201`, async () => {
      const res = await request(app)
        .post("/v1/auth/signup")
        .send({ ...validBody, ...patch });
      assert.equal(res.status, 201);
    });
  }
});

describe("POST /v1/auth/login", () => {
  test("#5 FR-02 정상 → 200, 새 sid", async () => {
    const { accessToken } = await signup("minsu01");
    const res = await login("minsu01", "password123");
    assert.equal(res.status, 200);
    assertTokenBody(res.body);
    assert.notEqual(
      decodeJwt(res.body.accessToken).sid,
      decodeJwt(accessToken).sid,
    );
  });

  test("#6 FR-02 없는 ID·틀린 비번·형식 위반 ID → 동일한 401 본문", async () => {
    await signup("minsu01");
    const rs = [
      await login("nobody01", "password123"),
      await login("minsu01", "wrongpass123"),
      await login("AB", "password123"),
    ];
    for (const r of rs) {
      assert.equal(r.status, 401);
      assert.equal(r.body.error.code, "AUTH_INVALID_CREDENTIALS");
    }
    assert.deepEqual(rs[1].body, rs[0].body);
    assert.deepEqual(rs[2].body, rs[0].body);
  });

  test("#6b password 누락 → 400 fields.password REQUIRED", async () => {
    const res = await request(app)
      .post("/v1/auth/login")
      .send({ loginId: "minsu01" });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, "VALIDATION_FAILED");
    assert.equal(res.body.error.fields.password, "REQUIRED");
  });

  test("#7 NFR-07 틀린 비번 10회 후 11회째는 올바른 비번이어도 429", async () => {
    await signup("minsu01");
    for (let i = 0; i < 10; i++) {
      const r = await login("minsu01", "wrongpass123");
      assert.equal(r.status, 401, `${i + 1}회째`);
    }
    const res = await login("minsu01", "password123");
    assert.equal(res.status, 429);
    assert.deepEqual(Object.keys(res.body), ["error"]);
    assert.deepEqual(Object.keys(res.body.error).sort(), ["code", "message"]);
    assert.equal(res.body.error.code, "RATE_LIMITED");
  });
});

describe("리프레시 토큰 쿠키·액세스 토큰·비밀번호 해시", () => {
  test("#8 PR-43 signup·login·refresh의 set-cookie 속성", async () => {
    const s = await request(app).post("/v1/auth/signup").send(validBody);
    assertRefreshCookie(s);
    const l = await login("minsu01", "password123");
    assertRefreshCookie(l);
    const r = await refresh(refreshTokenFrom(l));
    assert.equal(r.status, 200);
    assertRefreshCookie(r);
  });

  test("#9 PR-44 AT는 HS256, sub·sid·exp-iat=900, 개인정보 클레임 없음", async () => {
    const { userId, accessToken } = await signup("minsu01");
    assert.equal(decodeProtectedHeader(accessToken).alg, "HS256");
    const p = decodeJwt(accessToken);
    assert.equal(p.sub, String(userId));
    assert.match(
      p.sid as string,
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
    assert.equal((p.exp as number) - (p.iat as number), 900);
    assert.ok(!("loginId" in p) && !("name" in p));
  });

  test("#10 NFR-04·PR-45 password_hash는 평문이 아닌 argon2id PHC, 솔트 다름", async () => {
    await signup("minsu01", "password123");
    await signup("minsu02", "password123");
    const { rows } = await pool.query<{ password_hash: string }>(
      "SELECT password_hash FROM users ORDER BY user_id",
    );
    for (const { password_hash: h } of rows) {
      assert.ok(!h.includes("password123"));
      assert.match(
        h,
        /^\$argon2id\$v=19\$m=\d+,t=\d+,p=\d+\$[A-Za-z0-9+/]+\$[A-Za-z0-9+/]+$/,
      );
    }
    assert.notEqual(rows[0].password_hash, rows[1].password_hash);
  });
});

describe("로그", () => {
  test("#11 PR-48 로그에 비밀번호·토큰·해시가 없고 /me 요청 로그에 userId가 있다", async () => {
    const pw = "Sup3rSecretPw";
    const logs = (["info", "warn", "error"] as const).map((l) =>
      mock.method(logger, l, () => {}),
    );
    const s = await request(app)
      .post("/v1/auth/signup")
      .send({ loginId: "minsu01", password: pw, name: "민수" });
    const rt1 = refreshTokenFrom(s);
    await login("minsu01", "WrongPw123");
    const l = await login("minsu01", pw);
    const rt2 = refreshTokenFrom(l);
    const r = await refresh(rt2);
    const rt3 = refreshTokenFrom(r);
    const at: string = r.body.accessToken;
    await me(at);
    await request(app)
      .post("/v1/auth/logout")
      .set("Authorization", `Bearer ${at}`);

    const calls = logs.flatMap((m) =>
      m.mock.calls.map((c) => JSON.stringify(c.arguments)),
    );
    assert.ok(calls.length > 0);
    const secrets = [
      pw,
      "WrongPw123",
      s.body.accessToken,
      l.body.accessToken,
      at,
      ...[rt1, rt2, rt3].flatMap((t) => [t, sha256(t).toString("hex")]),
    ];
    for (const c of calls) {
      for (const sec of secrets)
        assert.ok(!c.includes(sec), "비밀값이 로그에 있음");
    }
    const meLog = calls.find((c) => c.includes("/v1/me"));
    assert.ok(meLog, "/v1/me 요청 로그 없음");
    assert.match(meLog, /"userId":\s*"?\d+/);
  });
});

describe("GET /v1/me와 인증 미들웨어", () => {
  test("#12 유효한 AT → 200 {userId:number, loginId, name}", async () => {
    const { userId, accessToken } = await signup(
      "minsu01",
      "password123",
      "민수",
    );
    const res = await me(accessToken);
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { userId, loginId: "minsu01", name: "민수" });
    assert.equal(typeof res.body.userId, "number");
  });

  const sign = (
    alg: string,
    secret: Uint8Array,
    claims: { sub?: string; exp?: number | null; iat?: number },
  ) => {
    const jwt = new SignJWT({ sid: randomUUID() })
      .setProtectedHeader({ alg })
      .setSubject(claims.sub ?? "1");
    if (claims.iat !== undefined) jwt.setIssuedAt(claims.iat);
    if (claims.exp !== null) jwt.setExpirationTime(claims.exp ?? "15m");
    return jwt.sign(secret);
  };

  test("#13 PR-44 잘못된·위조된 토큰 → 401 AUTH_TOKEN_INVALID", async () => {
    const { accessToken } = await signup("minsu01");
    const [h, , sig] = accessToken.split(".");
    const tamperedPayload = Buffer.from(
      JSON.stringify({ ...decodeJwt(accessToken), sub: "2" }),
    ).toString("base64url");
    const authHeaders: (string | undefined)[] = [
      undefined,
      "Bearer garbage",
      "Basic x",
      `Bearer ${await sign("HS256", new TextEncoder().encode("x".repeat(40)), {})}`,
      `Bearer ${new UnsecuredJWT({ sid: randomUUID() })
        .setSubject("1")
        .setExpirationTime("15m")
        .encode()}`,
      `Bearer ${await sign("HS512", key, {})}`,
      `Bearer ${h}.${tamperedPayload}.${sig}`,
      `Bearer ${await sign("HS256", key, { exp: null })}`,
    ];
    for (const auth of authHeaders) {
      const req = request(app).get("/v1/me");
      if (auth !== undefined) req.set("Authorization", auth);
      const res = await req;
      assert.equal(res.status, 401, String(auth));
      assert.equal(res.body.error.code, "AUTH_TOKEN_INVALID", String(auth));
    }
  });

  test("#14 만료된 AT → 401 AUTH_TOKEN_INVALID", async () => {
    const { userId } = await signup("minsu01");
    const now = Math.floor(Date.now() / 1000);
    const token = await sign("HS256", key, {
      sub: String(userId),
      iat: now - 1000,
      exp: now - 10,
    });
    const res = await me(token);
    assert.equal(res.status, 401);
    assert.equal(res.body.error.code, "AUTH_TOKEN_INVALID");
  });

  test("#15 BE-06 인증 없이 보호 경로 → 401 (아직 없는 경로 포함)", async () => {
    assert.equal((await request(app).get("/v1/me")).status, 401);
    assert.equal((await request(app).post("/v1/auth/logout")).status, 401);
    assert.equal((await request(app).get("/v1/categories")).status, 401);
  });
});

describe("POST /v1/auth/refresh", () => {
  test("#16 SQ-02 정상 → 새 RT·AT, 이전 행 replaced, 새 행은 같은 sid·7일 슬라이딩", async () => {
    const { accessToken, refreshToken: rt1 } = await signup("minsu01");
    const res = await refresh(rt1);
    assert.equal(res.status, 200);
    assertTokenBody(res.body);
    const rt2 = refreshTokenFrom(res);
    assert.notEqual(rt2, rt1);

    const old = await pool.query(
      "SELECT replaced_at, sid FROM refresh_tokens WHERE token_hash = $1",
      [sha256(rt1)],
    );
    assert.notEqual(old.rows[0].replaced_at, null);
    const next = await pool.query(
      `SELECT replaced_at, sid::text AS sid,
              expires_at > now() + interval '6 days 23 hours' AS fresh
         FROM refresh_tokens WHERE token_hash = $1`,
      [sha256(rt2)],
    );
    assert.equal(next.rows[0].replaced_at, null);
    assert.equal(next.rows[0].sid, old.rows[0].sid);
    assert.equal(next.rows[0].sid, decodeJwt(accessToken).sid);
    assert.equal(next.rows[0].fresh, true);
    assert.equal((await me(res.body.accessToken)).status, 200);
  });

  test("#17 PPQ-06 교체된 RT 재사용 → 그 세션 전체 폐기, 다른 세션은 유지", async () => {
    const { accessToken, refreshToken: rt1 } = await signup("minsu01");
    const rt2 = refreshTokenFrom(await refresh(rt1));
    const rtB = refreshTokenFrom(await login("minsu01", "password123"));

    assert.equal((await refresh(rt1)).status, 401);
    assert.equal((await refresh(rt2)).status, 401);
    const left = await pool.query(
      "SELECT 1 FROM refresh_tokens WHERE sid = $1",
      [decodeJwt(accessToken).sid],
    );
    assert.equal(left.rowCount, 0);
    assert.equal((await refresh(rtB)).status, 200);
  });

  test("#19 PR-43 쿠키·Origin 없음, 다른 Origin, 모르는·만료 RT → 401 AUTH_REFRESH_INVALID", async () => {
    const { refreshToken: rt } = await signup("minsu01");
    const expired = refreshTokenFrom(
      await request(app).post("/v1/auth/signup").send({
        loginId: "minsu02",
        password: "password123",
        name: "x",
      }),
    );
    await pool.query(
      "UPDATE refresh_tokens SET expires_at = now() - interval '1 second' WHERE token_hash = $1",
      [sha256(expired)],
    );
    const cases: [string, ReturnType<typeof refresh>][] = [
      ["쿠키 없음", refresh(undefined)],
      ["Origin 없음", refresh(rt, null)],
      ["다른 Origin", refresh(rt, "https://evil.example")],
      ["모르는 RT", refresh(randomBytes(32).toString("base64url"))],
      ["만료 RT", refresh(expired)],
    ];
    for (const [title, req] of cases) {
      const res = await req;
      assert.equal(res.status, 401, title);
      assert.equal(res.body.error.code, "AUTH_REFRESH_INVALID", title);
    }
    // 거절된 요청은 RT를 소모하지 않는다.
    assert.equal((await refresh(rt)).status, 200);
  });
});

describe("POST /v1/auth/logout", () => {
  test("#18 SQ-03 현재 세션만 종료 → 204, 쿠키 삭제, 다른 세션 RT 유지", async () => {
    const { accessToken, refreshToken: rtA } = await signup("minsu01");
    const rtB = refreshTokenFrom(await login("minsu01", "password123"));

    const res = await request(app)
      .post("/v1/auth/logout")
      .set("Authorization", `Bearer ${accessToken}`);
    assert.equal(res.status, 204);
    assert.equal(res.text, "");
    const attrs = cookieOf(res).split("; ");
    assert.equal(attrs[0], "refresh_token=");
    assert.ok(attrs.includes("Max-Age=0"));
    assert.ok(attrs.includes("Path=/v1/auth/refresh"));

    assert.equal((await refresh(rtA)).status, 401);
    assert.equal((await refresh(rtB)).status, 200);
  });
});
