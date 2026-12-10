import type { z } from "zod";
import { pool } from "../../db.ts";
import { overlapsRange } from "../../domain/period.ts";
import { getProgressStatus } from "../../domain/progress.ts";
import { expandOccurrences } from "../../domain/recurrence.ts";
import { AppError } from "../../lib/errors.ts";
import { logger } from "../../lib/logger.ts";
import { nowKst } from "../../lib/time.ts";
import { parseOrThrow } from "../../lib/validation.ts";
import * as repo from "./schedules.repo.ts";
import { scheduleSchema, type ScheduleInput } from "./schedules.schema.ts";
import type { listQuerySchema, patchSchema } from "./schedules.schema.ts";

const notFound = () => new AppError("SCHEDULE_NOT_FOUND", "schedule not found");

// BE-09·10(목록·공유 일정)도 같은 모양으로 응답한다.
export const withProgress = (item: repo.ScheduleItem) => ({
  ...item,
  progressStatus: getProgressStatus(item, nowKst()),
});

// 코드 단위 비교(로케일 영향 없음). 키가 ASCII 일시 문자열이다.
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

type ListQuery = z.output<typeof listQuerySchema>;

// 동률은 findVisible의 id 순서를 안정 정렬로 유지한다(방향과 무관하게 id 오름차순).
export async function list(userId: string, q: ListQuery) {
  const visible = await repo.findVisible(pool, userId, {
    mine: q.mine === "true",
    providerIds: q.providerId,
    categoryIds: q.categoryId,
  });
  const { from, to } = q;
  const inRange =
    from !== undefined && to !== undefined
      ? visible.filter((s) => overlapsRange(s, { from, to }))
      : visible;
  const items = inRange
    .map(withProgress)
    .filter(
      (s) => !q.progressStatus || q.progressStatus.includes(s.progressStatus),
    );
  const dir = q.order === "asc" ? 1 : -1;
  const key = (s: (typeof items)[number]) =>
    q.sort === "start"
      ? `${s.startDate} ${s.startTime ?? "00:00"}`
      : `${s.endDate} ${s.endTime ?? "24:00"}`;
  items.sort((a, b) => dir * cmp(key(a), key(b)));
  return { items };
}

export async function listOccurrences(
  userId: string,
  range: { from: string; to: string },
) {
  const rows = (await repo.findVisible(pool, userId))
    .map(withProgress)
    .flatMap((s) =>
      expandOccurrences(s, range).map((o) => ({
        scheduleId: s.scheduleId,
        title: s.title,
        allDay: o.allDay,
        startDate: o.startDate,
        startTime: o.startTime,
        endDate: o.endDate,
        endTime: o.endTime,
        isRecurring: s.recurrence !== null,
        categoryId: s.categoryId,
        categoryName: s.categoryName,
        progressStatus: s.progressStatus,
        providerId: s.providerId,
        providerName: s.providerName,
      })),
    );
  const key = (o: (typeof rows)[number]) =>
    `${o.startDate} ${o.startTime ?? "00:00"}`;
  rows.sort((a, b) => cmp(key(a), key(b)) || a.scheduleId - b.scheduleId);
  return { items: rows };
}

async function load(userId: string, id: string): Promise<repo.ScheduleItem> {
  const [item] = await repo.findVisible(pool, userId, { scheduleId: id });
  if (!item) throw notFound();
  return item;
}

const view = async (userId: string, id: string) =>
  withProgress(await load(userId, id));

// 내 조건 쓰기가 0행일 때: 보이면 남의 일정이라 403, 안 보이면 404.
async function denyWrite(userId: string, id: string): Promise<never> {
  await load(userId, id);
  throw new AppError("FORBIDDEN", "not allowed to modify this schedule");
}

// 남의/없는 카테고리는 복합 FK 위반으로 드러난다.
function mapCategory(err: unknown): unknown {
  const e = err as { code?: string; constraint?: string };
  if (
    e.code === "23503" &&
    e.constraint === "schedules_category_id_owner_id_fk"
  )
    return new AppError("CATEGORY_NOT_FOUND", "category not found");
  return err;
}

export async function create(userId: string, input: ScheduleInput) {
  let id: string;
  try {
    id = await repo.insert(pool, userId, input);
  } catch (err) {
    throw mapCategory(err);
  }
  logger.info({ userId, scheduleId: id }, "schedule created");
  return view(userId, id);
}

export const get = view;

export async function update(
  userId: string,
  id: string,
  patch: z.output<typeof patchSchema>,
) {
  const existing = await load(userId, id);
  if (existing.providerId !== null)
    throw new AppError("FORBIDDEN", "not allowed to modify this schedule");
  const merged = parseOrThrow(scheduleSchema, { ...existing, ...patch });
  let ok: boolean;
  try {
    ok = await repo.update(pool, id, userId, merged);
  } catch (err) {
    throw mapCategory(err);
  }
  if (!ok) throw notFound();
  return view(userId, id);
}

export async function remove(userId: string, id: string): Promise<void> {
  if (!(await repo.remove(pool, id, userId))) await denyWrite(userId, id);
  logger.info({ userId, scheduleId: id }, "schedule deleted");
}

export async function setCompletion(
  userId: string,
  id: string,
  completed: boolean,
) {
  if (!(await repo.setCompleted(pool, id, userId, completed)))
    await denyWrite(userId, id);
  return view(userId, id);
}
