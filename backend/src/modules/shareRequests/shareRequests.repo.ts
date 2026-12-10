import type { Db } from "../../db.ts";
import type { ShareRequestStatus } from "../../domain/shareTransitions.ts";

export type ShareRequestItem = {
  shareRequestId: number;
  requester: { userId: number; loginId: string; name: string };
  provider: { userId: number; loginId: string; name: string };
  message: string;
  status: string;
  requestedAt: string;
  decidedAt: string | null;
  endedAt: string | null;
  sharedCategories: { categoryId: number; name: string }[];
};

export async function findUserIdByLoginId(
  db: Db,
  loginId: string,
): Promise<string | undefined> {
  const { rows } = await db.query<{ user_id: string }>(
    "SELECT user_id FROM users WHERE login_id = $1",
    [loginId],
  );
  return rows[0]?.user_id;
}

export async function insert(
  db: Db,
  requesterId: string,
  providerId: string,
  message: string,
): Promise<string> {
  const { rows } = await db.query<{ share_request_id: string }>(
    `INSERT INTO share_requests (requester_id, provider_id, message, status)
     VALUES ($1, $2, $3, 'REQUESTED') RETURNING share_request_id`,
    [requesterId, providerId, message],
  );
  return rows[0]!.share_request_id;
}

const KST = `'YYYY-MM-DD"T"HH24:MI:SS"+09:00"'`;
const COLUMNS = ["requester_id", "provider_id", "share_request_id"] as const;

// BE-12도 쓰는 조회. col은 허용 목록의 컬럼만 SQL에 들어간다.
export async function select(
  db: Db,
  col: (typeof COLUMNS)[number],
  value: string,
): Promise<ShareRequestItem[]> {
  if (!COLUMNS.includes(col)) throw new Error("invalid column");
  const { rows } = await db.query<{ item: ShareRequestItem }>(
    `SELECT json_build_object(
       'shareRequestId', sr.share_request_id,
       'requester', json_build_object('userId', rq.user_id, 'loginId', rq.login_id, 'name', rq.name),
       'provider', json_build_object('userId', pv.user_id, 'loginId', pv.login_id, 'name', pv.name),
       'message', sr.message,
       'status', sr.status,
       'requestedAt', to_char(sr.requested_at AT TIME ZONE 'Asia/Seoul', ${KST}),
       'decidedAt', to_char(sr.decided_at AT TIME ZONE 'Asia/Seoul', ${KST}),
       'endedAt', to_char(sr.ended_at AT TIME ZONE 'Asia/Seoul', ${KST}),
       'sharedCategories', CASE WHEN sr.status = 'APPROVED' THEN coalesce((
           SELECT json_agg(json_build_object('categoryId', c.category_id, 'name', c.name) ORDER BY c.category_id)
           FROM share_request_categories src JOIN categories c ON c.category_id = src.category_id
           WHERE src.share_request_id = sr.share_request_id), '[]'::json) ELSE '[]'::json END
     ) AS item
     FROM share_requests sr
     JOIN users rq ON rq.user_id = sr.requester_id
     JOIN users pv ON pv.user_id = sr.provider_id
     WHERE sr.${col} = $1
     ORDER BY sr.requested_at DESC, sr.share_request_id DESC`,
    [value],
  );
  return rows.map((r) => r.item);
}

export async function findForParty(db: Db, id: string, userId: string) {
  const { rows } = await db.query<{
    status: ShareRequestStatus;
    requester_id: string;
    provider_id: string;
  }>(
    `SELECT status, requester_id, provider_id FROM share_requests
     WHERE share_request_id = $1 AND (requester_id = $2 OR provider_id = $2)`,
    [id, userId],
  );
  return rows[0];
}

// 조건부 UPDATE: 동시 요청 중 하나만 1행을 갱신한다. 시각 규칙은 7-erd 2.4.
export async function updateStatus(
  db: Db,
  id: string,
  fromStatus: ShareRequestStatus,
  next: ShareRequestStatus,
): Promise<boolean> {
  const r = await db.query(
    `UPDATE share_requests SET
       status = $3::text,
       decided_at = CASE WHEN $3::text IN ('APPROVED','REJECTED') THEN now()
                         WHEN $3::text = 'CANCELED' THEN NULL ELSE decided_at END,
       ended_at = CASE WHEN $3::text = 'APPROVED' THEN NULL ELSE now() END
     WHERE share_request_id = $1 AND status = $2`,
    [id, fromStatus, next],
  );
  return r.rowCount === 1;
}

export async function insertCategories(
  db: Db,
  id: string,
  providerId: string,
  categoryIds: number[],
): Promise<number> {
  const r = await db.query(
    `INSERT INTO share_request_categories (share_request_id, category_id, provider_id)
     SELECT $1, c.category_id, c.owner_id FROM categories c
     WHERE c.category_id = ANY($2::bigint[]) AND c.owner_id = $3`,
    [id, categoryIds, providerId],
  );
  return r.rowCount ?? 0;
}
