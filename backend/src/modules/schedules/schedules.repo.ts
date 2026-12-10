import type { Db } from "../../db.ts";
import type { SchedulePeriod } from "../../domain/recurrence.ts";
import type { ScheduleInput } from "./schedules.schema.ts";

export type ScheduleItem = SchedulePeriod & {
  scheduleId: number;
  title: string;
  memo: string | null;
  categoryId: number;
  categoryName: string;
  completed: boolean;
  providerId: number | null;
  providerName: string | null;
};

// 출처 조건(mine·providerIds)은 하나라도 있으면 고른 출처만, categoryIds는 내 일정에만 적용한다(BR-22).
export type VisibleFilter = {
  scheduleId?: string;
  mine?: boolean;
  providerIds?: string[];
  categoryIds?: string[];
};

// 가시성(PR-14)의 유일한 정의: 내 일정 + 승인된 공유로 연결된 카테고리의 일정.
export async function findVisible(
  db: Db,
  userId: string,
  f: VisibleFilter = {},
): Promise<ScheduleItem[]> {
  const { rows } = await db.query<{ item: ScheduleItem }>(
    `SELECT json_build_object(
       'scheduleId', s.schedule_id, 'title', s.title, 'memo', s.memo,
       'categoryId', s.category_id, 'categoryName', c.name, 'allDay', s.all_day,
       'startDate', s.start_date, 'startTime', to_char(s.start_time, 'HH24:MI'),
       'endDate', s.end_date, 'endTime', to_char(s.end_time, 'HH24:MI'),
       'recurrence', CASE WHEN s.recurrence_frequency IS NULL THEN NULL
         ELSE json_build_object('frequency', s.recurrence_frequency,
           'untilDate', s.recurrence_until) END,
       'completed', s.completed, 'providerId', u.user_id, 'providerName', u.name) AS item
     FROM schedules s
     JOIN categories c ON c.category_id = s.category_id
     LEFT JOIN users u ON u.user_id = s.owner_id AND s.owner_id <> $1
     WHERE (s.owner_id = $1 OR s.category_id IN (
       SELECT src.category_id FROM share_requests sr
       JOIN share_request_categories src ON src.share_request_id = sr.share_request_id
       WHERE sr.requester_id = $1 AND sr.status = 'APPROVED'))
       AND ($2::bigint IS NULL OR s.schedule_id = $2)
       AND ((NOT $3::boolean AND $4::bigint[] IS NULL)
         OR ($3 AND s.owner_id = $1)
         OR (s.owner_id <> $1 AND s.owner_id = ANY($4)))
       AND ($5::bigint[] IS NULL OR (s.owner_id = $1 AND s.category_id = ANY($5)))
     ORDER BY s.schedule_id`,
    [
      userId,
      f.scheduleId ?? null,
      f.mine ?? false,
      f.providerIds ?? null,
      f.categoryIds ?? null,
    ],
  );
  return rows.map((r) => r.item);
}

const values = (s: ScheduleInput) => [
  s.title,
  s.memo ?? null,
  s.allDay,
  s.startDate,
  s.startTime ?? null,
  s.endDate,
  s.endTime ?? null,
  s.recurrence?.frequency ?? null,
  s.recurrence?.untilDate ?? null,
];

// categoryId가 없으면 기본 카테고리(BR-04).
export async function insert(
  db: Db,
  ownerId: string,
  s: ScheduleInput,
): Promise<string> {
  const { rows } = await db.query<{ schedule_id: string }>(
    `INSERT INTO schedules (owner_id, category_id, title, memo, all_day,
       start_date, start_time, end_date, end_time, recurrence_frequency, recurrence_until)
     VALUES ($1, coalesce($2::bigint,
       (SELECT category_id FROM categories WHERE owner_id = $1 AND is_default)),
       $3, $4, $5, $6, $7, $8, $9, $10, $11)
     RETURNING schedule_id`,
    [ownerId, s.categoryId ?? null, ...values(s)],
  );
  return rows[0]!.schedule_id;
}

export async function update(
  db: Db,
  scheduleId: string,
  ownerId: string,
  s: ScheduleInput,
): Promise<boolean> {
  const res = await db.query(
    `UPDATE schedules SET category_id = $3, title = $4, memo = $5, all_day = $6,
       start_date = $7, start_time = $8, end_date = $9, end_time = $10,
       recurrence_frequency = $11, recurrence_until = $12
     WHERE schedule_id = $1 AND owner_id = $2`,
    [scheduleId, ownerId, s.categoryId, ...values(s)],
  );
  return (res.rowCount ?? 0) > 0;
}

export async function remove(
  db: Db,
  scheduleId: string,
  ownerId: string,
): Promise<boolean> {
  const res = await db.query(
    "DELETE FROM schedules WHERE schedule_id = $1 AND owner_id = $2",
    [scheduleId, ownerId],
  );
  return (res.rowCount ?? 0) > 0;
}

export async function setCompleted(
  db: Db,
  scheduleId: string,
  ownerId: string,
  completed: boolean,
): Promise<boolean> {
  const res = await db.query(
    "UPDATE schedules SET completed = $3 WHERE schedule_id = $1 AND owner_id = $2",
    [scheduleId, ownerId, completed],
  );
  return (res.rowCount ?? 0) > 0;
}
