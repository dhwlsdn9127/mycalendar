import { decodeJwt } from "jose";
import request from "supertest";
import { app } from "../src/app.ts";
import { config } from "../src/config.ts";
import { pool } from "../src/db.ts";

export { pool } from "../src/db.ts";

const url = config.DATABASE_URL;
// 개발 DB 데이터를 지우지 않도록 테스트 DB(이름이 _test로 끝남)만 허용한다.
if (!/\/[^/?]+_test(\?|$)/.test(url)) {
  throw new Error(
    "테스트는 이름이 _test로 끝나는 DB에서만 실행한다(.env.test 확인).",
  );
}

const TABLES = [
  "users",
  "categories",
  "schedules",
  "share_requests",
  "share_request_categories",
  "refresh_tokens",
];

export async function resetDb(): Promise<void> {
  await pool.query(`TRUNCATE ${TABLES.join(", ")} RESTART IDENTITY CASCADE`);
}

export async function insertUser(loginId: string): Promise<number> {
  const { rows } = await pool.query<{ user_id: string }>(
    "INSERT INTO users (login_id, password_hash, name) VALUES ($1, 'x', $1) RETURNING user_id",
    [loginId],
  );
  return Number(rows[0].user_id);
}

export async function insertCategory(
  ownerId: number,
  name: string,
  isDefault = false,
): Promise<number> {
  const { rows } = await pool.query<{ category_id: string }>(
    "INSERT INTO categories (owner_id, name, is_default) VALUES ($1, $2, $3) RETURNING category_id",
    [ownerId, name, isDefault],
  );
  return Number(rows[0].category_id);
}

export async function insertSchedule(
  ownerId: number,
  categoryId: number,
): Promise<number> {
  const { rows } = await pool.query<{ schedule_id: string }>(
    `INSERT INTO schedules (owner_id, category_id, title, start_date, end_date, all_day)
     VALUES ($1, $2, '일정', '2026-12-10', '2026-12-10', true) RETURNING schedule_id`,
    [ownerId, categoryId],
  );
  return Number(rows[0].schedule_id);
}

export async function insertShareRequest(
  requesterId: number,
  providerId: number,
  status = "REQUESTED",
): Promise<number> {
  const decided = ["REQUESTED", "CANCELED"].includes(status) ? null : "now()";
  const ended = ["REQUESTED", "APPROVED"].includes(status) ? null : "now()";
  const { rows } = await pool.query<{ share_request_id: string }>(
    `INSERT INTO share_requests (requester_id, provider_id, message, status, decided_at, ended_at)
     VALUES ($1, $2, '요청', $3, ${decided}, ${ended}) RETURNING share_request_id`,
    [requesterId, providerId, status],
  );
  return Number(rows[0].share_request_id);
}

export function refreshTokenFrom(res: request.Response): string {
  const cookies = [res.headers["set-cookie"] ?? []].flat();
  const match = cookies.join("\n").match(/(?:^|\n)refresh_token=([^;\n]*)/);
  if (!match) throw new Error("set-cookie에 refresh_token이 없다.");
  return match[1];
}

// API로 가입한다(기본 카테고리·RT 포함). 로그인 헬퍼는 레이트리밋 간섭 때문에 두지 않는다.
export async function signup(
  loginId: string,
  password = "password123",
  name = loginId,
): Promise<{ userId: number; accessToken: string; refreshToken: string }> {
  const res = await request(app)
    .post("/v1/auth/signup")
    .send({ loginId, password, name });
  if (res.status !== 201) throw new Error(`signup 실패: ${res.status}`);
  const accessToken: string = res.body.accessToken;
  return {
    userId: Number(decodeJwt(accessToken).sub),
    accessToken,
    refreshToken: refreshTokenFrom(res),
  };
}

export async function insertShareCategory(
  shareRequestId: number,
  categoryId: number,
  providerId: number,
): Promise<void> {
  await pool.query(
    "INSERT INTO share_request_categories (share_request_id, category_id, provider_id) VALUES ($1, $2, $3)",
    [shareRequestId, categoryId, providerId],
  );
}

export async function defaultCategoryId(ownerId: number): Promise<number> {
  const { rows } = await pool.query<{ category_id: string }>(
    "SELECT category_id FROM categories WHERE owner_id = $1 AND is_default",
    [ownerId],
  );
  return Number(rows[0].category_id);
}
