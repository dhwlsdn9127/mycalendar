// 일정 폼 상태·검증·요청 변환(순수 함수). 날짜·시간은 문자열 그대로 비교한다(PR-26).
import type {
  FieldErrorCode,
  LocalDate,
  RecurrenceFrequency,
  Schedule,
  ScheduleCreateRequest,
  ScheduleUpdateRequest,
} from "../../api/types";
import { isValidDate } from "../../lib/dateString";
import { checkScheduleMemo, checkScheduleTitle } from "../../lib/validation";

export interface ScheduleFormState {
  title: string;
  /** 카테고리 ID 문자열. 빈 값이면 '기본' 카테고리(목록이 로드된 뒤 결정). */
  categoryId: string;
  allDay: boolean;
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  frequency: RecurrenceFrequency | "";
  untilMode: "none" | "date";
  untilDate: string;
  memo: string;
}

export type FormErrors = Partial<
  Record<
    "title" | "memo" | "startDate" | "startTime" | "endDate" | "endTime" | "recurrence.untilDate",
    FieldErrorCode
  >
>;

export const DEFAULT_START_TIME = "09:00";
export const DEFAULT_END_TIME = "10:00";

export function initialFormState(initial: Schedule | undefined, defaultDate: LocalDate) {
  const s: ScheduleFormState = {
    title: initial?.title ?? "",
    categoryId: initial ? String(initial.categoryId) : "",
    allDay: initial?.allDay ?? true,
    startDate: initial?.startDate ?? defaultDate,
    startTime: initial?.startTime ?? DEFAULT_START_TIME,
    endDate: initial?.endDate ?? defaultDate,
    endTime: initial?.endTime ?? DEFAULT_END_TIME,
    frequency: initial?.recurrence?.frequency ?? "",
    untilMode: initial?.recurrence?.untilDate ? "date" : "none",
    untilDate: initial?.recurrence?.untilDate ?? "",
    memo: initial?.memo ?? "",
  };
  return s;
}

function dateCheck(v: string): FieldErrorCode | null {
  return v === "" ? "REQUIRED" : isValidDate(v) ? null : "INVALID_FORMAT";
}

export function validateScheduleForm(f: ScheduleFormState): FormErrors {
  const e: FormErrors = {};
  const set = <K extends keyof FormErrors>(k: K, v: FieldErrorCode | null) => {
    if (v) e[k] = v;
  };
  set("title", checkScheduleTitle(f.title));
  set("memo", checkScheduleMemo(f.memo));
  set("startDate", dateCheck(f.startDate));
  set("endDate", dateCheck(f.endDate));
  if (!f.allDay) {
    set("startTime", f.startTime ? null : "REQUIRED");
    set("endTime", f.endTime ? null : "REQUIRED");
  }
  if (!e.startDate && !e.endDate && !e.startTime && !e.endTime) {
    // 같은 날짜면 시간까지 비교한다. 시작 = 종료는 허용(BR-08).
    const start = `${f.startDate} ${f.allDay ? "" : f.startTime}`;
    const end = `${f.endDate} ${f.allDay ? "" : f.endTime}`;
    if (start > end) e.endDate = "END_BEFORE_START";
  }
  if (f.frequency && f.untilMode === "date") {
    const until = dateCheck(f.untilDate);
    set("recurrence.untilDate", until);
    if (!until && !e.startDate && f.untilDate < f.startDate)
      e["recurrence.untilDate"] = "UNTIL_BEFORE_START";
  }
  return e;
}

/**
 * 요청 본문. 종일이면 등록은 시간 필드를 보내지 않고, 수정(PATCH)은 기존 시간을 지우도록 null을 보낸다(BR-07).
 * 수정은 전체 필드를 보내 병합 결과가 항상 폼과 같게 한다.
 */
export function toRequest(
  f: ScheduleFormState,
  categoryId: number,
  mode: "create" | "edit",
): ScheduleCreateRequest & ScheduleUpdateRequest {
  const body: ScheduleCreateRequest = {
    title: f.title.trim(),
    memo: f.memo.trim() || null,
    categoryId,
    allDay: f.allDay,
    startDate: f.startDate,
    endDate: f.endDate,
    recurrence: f.frequency
      ? { frequency: f.frequency, untilDate: f.untilMode === "date" ? f.untilDate : null }
      : null,
  };
  if (!f.allDay) {
    body.startTime = f.startTime;
    body.endTime = f.endTime;
  } else if (mode === "edit") {
    body.startTime = null;
    body.endTime = null;
  }
  return body;
}

export const isDirty = (a: ScheduleFormState, b: ScheduleFormState) =>
  JSON.stringify(a) !== JSON.stringify(b);
