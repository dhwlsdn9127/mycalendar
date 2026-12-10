import type { Db } from "../../db.ts";
import { config } from "../../config.ts";

export const REFRESH_TOKEN_TTL_SECONDS = config.REFRESH_TOKEN_TTL_SECONDS;

export async function insertUser(
  db: Db,
  loginId: string,
  passwordHash: string,
  name: string,
): Promise<string> {
  const { rows } = await db.query<{ user_id: string }>(
    "INSERT INTO users (login_id, password_hash, name) VALUES ($1, $2, $3) RETURNING user_id",
    [loginId, passwordHash, name],
  );
  return rows[0]!.user_id;
}

export async function insertDefaultCategory(
  db: Db,
  userId: string,
): Promise<void> {
  await db.query(
    "INSERT INTO categories (owner_id, name, is_default) VALUES ($1, '기본', true)",
    [userId],
  );
}

export async function findUserByLoginId(
  db: Db,
  loginId: string,
): Promise<{ user_id: string; password_hash: string } | undefined> {
  const { rows } = await db.query<{ user_id: string; password_hash: string }>(
    "SELECT user_id, password_hash FROM users WHERE login_id = $1",
    [loginId],
  );
  return rows[0];
}

export async function findUserById(
  db: Db,
  userId: string,
): Promise<{ user_id: string; login_id: string; name: string } | undefined> {
  const { rows } = await db.query<{
    user_id: string;
    login_id: string;
    name: string;
  }>("SELECT user_id, login_id, name FROM users WHERE user_id = $1", [userId]);
  return rows[0];
}

// schedules→categories FK가 RESTRICT라 일정을 먼저 지운다. 나머지는 users CASCADE. 사용자가 있었으면 true.
export async function deleteUserWithSchedules(
  db: Db,
  userId: string,
): Promise<boolean> {
  await db.query("DELETE FROM schedules WHERE owner_id = $1", [userId]);
  const res = await db.query("DELETE FROM users WHERE user_id = $1", [userId]);
  return (res.rowCount ?? 0) > 0;
}

export async function insertRefreshToken(
  db: Db,
  userId: string,
  sid: string,
  tokenHash: Buffer,
): Promise<void> {
  await db.query(
    `INSERT INTO refresh_tokens (user_id, sid, token_hash, expires_at)
     VALUES ($1, $2, $3, now() + make_interval(secs => $4))`,
    [userId, sid, tokenHash, REFRESH_TOKEN_TTL_SECONDS],
  );
}

// 사용 가능한 RT만 교체 처리한다. 없으면 undefined.
export async function replaceRefreshToken(
  db: Db,
  tokenHash: Buffer,
): Promise<{ user_id: string; sid: string } | undefined> {
  const { rows } = await db.query<{ user_id: string; sid: string }>(
    `UPDATE refresh_tokens SET replaced_at = now()
     WHERE token_hash = $1 AND replaced_at IS NULL AND expires_at > now()
     RETURNING user_id, sid`,
    [tokenHash],
  );
  return rows[0];
}

// 이미 교체된 RT의 재사용이면 그 세션 전체를 폐기하고 (userId, sid)를 돌려준다.
export async function deleteSessionOfReplacedToken(
  db: Db,
  tokenHash: Buffer,
): Promise<{ user_id: string; sid: string } | undefined> {
  const { rows } = await db.query<{ user_id: string; sid: string }>(
    `DELETE FROM refresh_tokens
     WHERE (user_id, sid) IN (
       SELECT user_id, sid FROM refresh_tokens
       WHERE token_hash = $1 AND replaced_at IS NOT NULL)
     RETURNING user_id, sid`,
    [tokenHash],
  );
  return rows[0];
}

export async function deleteSession(
  db: Db,
  userId: string,
  sid: string,
): Promise<void> {
  await db.query("DELETE FROM refresh_tokens WHERE user_id = $1 AND sid = $2", [
    userId,
    sid,
  ]);
}
