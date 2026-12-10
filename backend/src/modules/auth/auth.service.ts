import {
  argon2,
  createHash,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import { SignJWT } from "jose";
import { config } from "../../config.ts";
import { pool, withTransaction } from "../../db.ts";
import { AppError } from "../../lib/errors.ts";
import { logger } from "../../lib/logger.ts";
import type { LoginInput, SignupInput } from "./auth.schema.ts";
import * as repo from "./auth.repo.ts";

const argon2Async = promisify(argon2);

// OWASP 최소 권장 파라미터(README 6절).
const MEMORY = 19456;
const PASSES = 2;
const PARALLELISM = 1;
const TAG_LENGTH = 32;

const b64 = (b: Buffer) => b.toString("base64").replace(/=+$/, "");

async function derive(
  password: string,
  salt: Buffer,
  m: number,
  t: number,
  p: number,
): Promise<Buffer> {
  return argon2Async("argon2id", {
    message: password,
    nonce: salt,
    memory: m,
    passes: t,
    parallelism: p,
    tagLength: TAG_LENGTH,
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await derive(password, salt, MEMORY, PASSES, PARALLELISM);
  return `$argon2id$v=19$m=${MEMORY},t=${PASSES},p=${PARALLELISM}$${b64(salt)}$${b64(hash)}`;
}

const PHC =
  /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/;

export async function verifyPassword(
  password: string,
  stored: string,
): Promise<boolean> {
  const m = PHC.exec(stored);
  if (!m) return false;
  const expected = Buffer.from(m[5]!, "base64");
  if (expected.length !== TAG_LENGTH) return false;
  const actual = await derive(
    password,
    Buffer.from(m[4]!, "base64"),
    Number(m[1]),
    Number(m[2]),
    Number(m[3]),
  );
  return timingSafeEqual(actual, expected);
}

// 없는 사용자도 같은 비용으로 검증해 응답 시간 차이를 줄인다.
const DUMMY_HASH = await hashPassword(randomBytes(16).toString("hex"));

const ACCESS_TOKEN_TTL_SECONDS = config.JWT_ACCESS_TTL_SECONDS;
const accessKey = new TextEncoder().encode(config.JWT_ACCESS_SECRET);

function signAccessToken(userId: string, sid: string): Promise<string> {
  return new SignJWT({ sid })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(`${ACCESS_TOKEN_TTL_SECONDS}s`)
    .sign(accessKey);
}

const sha256 = (rt: string) => createHash("sha256").update(rt).digest();
const newRefreshToken = () => randomBytes(32).toString("base64url");

export type Tokens = { accessToken: string; refreshToken: string };

export async function signup(input: SignupInput): Promise<Tokens> {
  const passwordHash = await hashPassword(input.password);
  const sid = randomUUID();
  const refreshToken = newRefreshToken();
  let userId: string;
  try {
    userId = await withTransaction(async (c) => {
      const id = await repo.insertUser(
        c,
        input.loginId,
        passwordHash,
        input.name,
      );
      await repo.insertDefaultCategory(c, id);
      await repo.insertRefreshToken(c, id, sid, sha256(refreshToken));
      return id;
    });
  } catch (err) {
    const e = err as { code?: string; constraint?: string };
    if (e.code === "23505" && e.constraint === "users_login_id_uq")
      throw new AppError("LOGIN_ID_TAKEN", "login id already exists");
    logger.error({ err }, "signup transaction failed");
    throw err;
  }
  return { accessToken: await signAccessToken(userId, sid), refreshToken };
}

export async function login(input: LoginInput): Promise<Tokens> {
  const user = await repo.findUserByLoginId(pool, input.loginId);
  const ok = await verifyPassword(
    input.password,
    user?.password_hash ?? DUMMY_HASH,
  );
  if (!user || !ok) {
    logger.warn("login failed");
    throw new AppError(
      "AUTH_INVALID_CREDENTIALS",
      "invalid login id or password",
    );
  }
  const sid = randomUUID();
  const refreshToken = newRefreshToken();
  await repo.insertRefreshToken(pool, user.user_id, sid, sha256(refreshToken));
  return {
    accessToken: await signAccessToken(user.user_id, sid),
    refreshToken,
  };
}

export async function refresh(oldToken: string): Promise<Tokens> {
  const oldHash = sha256(oldToken);
  const refreshToken = newRefreshToken();
  let reused: { user_id: string; sid: string } | undefined;
  const row = await withTransaction(async (c) => {
    const r = await repo.replaceRefreshToken(c, oldHash);
    if (!r) {
      reused = await repo.deleteSessionOfReplacedToken(c, oldHash);
      return undefined;
    }
    await repo.insertRefreshToken(c, r.user_id, r.sid, sha256(refreshToken));
    return r;
  });
  // 던지는 일은 트랜잭션이 커밋된 뒤에 한다(안에서 던지면 세션 삭제가 롤백된다).
  if (!row) {
    if (reused)
      logger.warn(
        { userId: reused.user_id, sid: reused.sid },
        "refresh token reuse detected",
      );
    throw new AppError("AUTH_REFRESH_INVALID", "refresh token is invalid");
  }
  return {
    accessToken: await signAccessToken(row.user_id, row.sid),
    refreshToken,
  };
}

export async function logout(userId: string, sid: string): Promise<void> {
  await repo.deleteSession(pool, userId, sid);
}

export async function withdraw(userId: string): Promise<void> {
  const deleted = await withTransaction((c) =>
    repo.deleteUserWithSchedules(c, userId),
  );
  if (!deleted)
    throw new AppError(
      "AUTH_TOKEN_INVALID",
      "access token is invalid or expired",
    );
  logger.info({ userId }, "user withdrawn");
}

export async function getMe(
  userId: string,
): Promise<{ userId: number; loginId: string; name: string }> {
  const u = await repo.findUserById(pool, userId);
  if (!u)
    throw new AppError(
      "AUTH_TOKEN_INVALID",
      "access token is invalid or expired",
    );
  return { userId: Number(u.user_id), loginId: u.login_id, name: u.name };
}
