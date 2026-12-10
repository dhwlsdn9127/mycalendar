import { z } from "zod";
import { addFieldIssue, text } from "../../lib/validation.ts";

const localDate = z.iso.date().refine((s) => s >= "0001");
const localTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

const memo = z
  .string()
  .trim()
  .superRefine((s, ctx) => {
    if ([...s].length > 1000) addFieldIssue(ctx, "TOO_LONG");
  })
  .transform((s) => s || null)
  .nullish();

const fields = z.object({
  title: text(1, 100),
  memo,
  categoryId: z.int().positive().nullish(),
  allDay: z.boolean(),
  startDate: localDate,
  endDate: localDate,
  startTime: localTime.nullish(),
  endTime: localTime.nullish(),
  recurrence: z
    .object({
      frequency: z.enum(["DAILY", "WEEKLY", "MONTHLY", "YEARLY"]),
      untilDate: localDate.nullable(),
    })
    .nullish(),
});

// 형식 검증이 실패하면 값이 없을 수 있어 문자열일 때만 비교한다.
export const scheduleSchema = fields.superRefine((s, ctx) => {
  for (const key of ["startTime", "endTime"] as const) {
    if (s.allDay === true && s[key] != null)
      addFieldIssue(ctx, "INVALID_FORMAT", [key]);
    if (s.allDay === false && s[key] == null)
      addFieldIssue(ctx, "REQUIRED", [key]);
  }
  if (typeof s.startDate === "string" && typeof s.endDate === "string") {
    // 종일이면 시간 필드는 이미 오류이므로 날짜만 비교한다.
    const t = s.allDay
      ? { start: null, end: null }
      : { start: s.startTime, end: s.endTime };
    const start = `${s.startDate} ${t.start ?? "00:00"}`;
    const end = `${s.endDate} ${t.end ?? "00:00"}`;
    if (start > end) addFieldIssue(ctx, "END_BEFORE_START", ["endDate"]);
  }
  const until = s.recurrence?.untilDate;
  if (typeof until === "string" && until < s.startDate)
    addFieldIssue(ctx, "UNTIL_BEFORE_START", ["recurrence", "untilDate"]);
});

export type ScheduleInput = z.output<typeof scheduleSchema>;

export const patchSchema = fields
  .partial()
  .extend({ categoryId: z.int().positive().optional() })
  .refine((p) => Object.keys(p).length > 0);

export const completionSchema = z.object({ completed: z.boolean() });

// 쿼리: 반복 키는 string[], 단일 키는 string(Express 5 simple parser).
const idString = (s: string) => /^[1-9]\d{0,17}$/.test(s);
const many = (ok: (s: string) => boolean) =>
  z
    .union([z.string(), z.array(z.string())])
    .transform((v) => [v].flat())
    .refine((a) => a.every(ok));

// 기간 검사 공통. 둘 다 문자열일 때만 비교한다(형식 오류면 값이 없을 수 있다).
const MS_PER_DAY = 86_400_000;
function checkRange(
  q: { from?: string | undefined; to?: string | undefined },
  ctx: z.RefinementCtx,
  maxDays: number,
): void {
  if (typeof q.from !== "string" || typeof q.to !== "string") return;
  if (q.from > q.to) return addFieldIssue(ctx, "END_BEFORE_START", ["to"]);
  const days = (Date.parse(q.to) - Date.parse(q.from)) / MS_PER_DAY + 1;
  if (days > maxDays) addFieldIssue(ctx, "TOO_LONG", ["to"]);
}

export const listQuerySchema = z
  .object({
    mine: z.enum(["true", "false"]).optional(),
    providerId: many(idString).optional(),
    categoryId: many(idString).optional(),
    progressStatus: many((s) =>
      ["NOT_STARTED", "IN_PROGRESS", "DONE", "OVERDUE"].includes(s),
    ).optional(),
    from: localDate.optional(),
    to: localDate.optional(),
    sort: z.enum(["start", "end"]).default("start"),
    order: z.enum(["asc", "desc"]).default("asc"),
  })
  .superRefine((q, ctx) => {
    if (q.from === undefined && q.to !== undefined)
      addFieldIssue(ctx, "REQUIRED", ["from"]);
    if (q.to === undefined && q.from !== undefined)
      addFieldIssue(ctx, "REQUIRED", ["to"]);
    checkRange(q, ctx, Infinity);
  });

export const occurrencesQuerySchema = z
  .object({ from: localDate, to: localDate })
  .superRefine((q, ctx) => checkRange(q, ctx, 62));
