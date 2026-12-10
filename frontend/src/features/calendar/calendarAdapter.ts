// 회차 응답 ↔ 캘린더 라이브러리 형식 변환. 라이브러리에 의존하지 않는 순수 함수(PR-18).
// 날짜는 문자열 그대로 넘긴다. 라이브러리는 timeZone 'UTC'로 두어 변환이 일어나지 않는다(PR-26).
import type { LocalDate, Occurrence } from "../../api/types";
import { t } from "../../i18n";
import { addDays } from "../../lib/dateString";
import { categoryColor, categoryInitial, categoryTextColor } from "../../lib/display";

export type CalendarViewKind = "month" | "week" | "day";

export const VIEW_TYPES: Record<CalendarViewKind, string> = {
  month: "dayGridMonth",
  week: "timeGridWeek",
  day: "timeGridDay",
};

export interface CalendarEvent {
  id: string;
  title: string;
  start: string;
  end: string;
  allDay: boolean;
  extendedProps: { occurrence: Occurrence };
  /** 내 일정: 카테고리 색 채움. 공유받은 일정: className으로 연한 바탕 + 왼쪽 세로선(CalendarView.module.css). */
  color?: string;
  contrastColor?: string;
  className?: string;
  startEditable?: boolean;
}

/** 색 순번 조회용. categoryId → 내 카테고리 목록 순번, providerId → 제공자 목록 순번(BR-24, BR-17). */
export interface ColorIndex {
  categories: ReadonlyMap<number, number>;
  providers: ReadonlyMap<number, number>;
}

/** 공유받은 일정 막대의 CSS 클래스 접두사. 6색 순환(9-style 3.3). */
export const SHARED_CLASS = "mc-shared";
export const providerClass = (index: number) => `mc-provider-${((index % 6) + 6) % 6}`;

function eventStyle(
  o: Occurrence,
  ix: ColorIndex,
): Pick<CalendarEvent, "color" | "contrastColor" | "className"> {
  if (o.providerId !== null) {
    const i = ix.providers.get(o.providerId) ?? 0;
    return { className: `${SHARED_CLASS} ${providerClass(i)}` };
  }
  const i = ix.categories.get(o.categoryId);
  return i === undefined ? {} : { color: categoryColor(i), contrastColor: categoryTextColor(i) };
}

/** 막대 앞머리: 내 일정은 `[첫 글자]`, 공유받은 일정은 제공자 이름(BR-24, BR-17). */
export const occurrencePrefix = (o: Occurrence): string =>
  o.providerId === null ? `[${categoryInitial(o.categoryName)}]` : (o.providerName ?? "");

/** 드래그 이동 허용: 내 일정(providerId null)이면서 비반복(BR-13, Q-29). */
export const canDrag = (o: Occurrence): boolean => o.providerId === null && !o.isRecurring;

const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const fromMin = (m: number) =>
  `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** 기간을 유지한 채 days일·minutes분 옮긴 날짜·시간(종일이면 시간 없음). 시간은 자정을 넘으면 날짜로 올린다. */
export function shiftOccurrence(
  o: Occurrence,
  delta: { days: number; minutes: number },
): Pick<Occurrence, "startDate" | "endDate"> & { startTime?: string; endTime?: string } {
  if (o.allDay || o.startTime === null || o.endTime === null) {
    return { startDate: addDays(o.startDate, delta.days), endDate: addDays(o.endDate, delta.days) };
  }
  const part = (date: string, time: string) => {
    const total = toMin(time) + delta.minutes;
    const carry = Math.floor(total / 1440);
    return {
      date: addDays(date, delta.days + carry),
      time: fromMin(((total % 1440) + 1440) % 1440),
    };
  };
  const s = part(o.startDate, o.startTime);
  const e = part(o.endDate, o.endTime);
  return { startDate: s.date, startTime: s.time, endDate: e.date, endTime: e.time };
}

/** 종일은 날짜만, 시간 지정은 `YYYY-MM-DDTHH:mm`(오프셋 없음). 종일의 end는 라이브러리 규칙상 종료일 다음 날(배타). */
export function occurrencesToEvents(
  occurrences: readonly Occurrence[],
  colorIndex?: ColorIndex,
  draggable = false,
): CalendarEvent[] {
  return occurrences.map((o) => {
    const timed = !o.allDay && o.startTime !== null && o.endTime !== null;
    return {
      id: `${o.scheduleId}:${o.startDate}`,
      title: o.title,
      start: timed ? `${o.startDate}T${o.startTime}` : o.startDate,
      end: timed ? `${o.endDate}T${o.endTime}` : addDays(o.endDate, 1),
      allDay: !timed,
      extendedProps: { occurrence: o },
      ...(colorIndex && eventStyle(o, colorIndex)),
      ...(draggable && { startEditable: canDrag(o) }),
    };
  });
}

/** 라이브러리의 표시 범위(끝 배타, ISO 문자열)를 API 요청 범위(끝 포함, 날짜)로 바꾼다. */
export function toQueryRange(startStr: string, endStr: string): { from: LocalDate; to: LocalDate } {
  return { from: startStr.slice(0, 10), to: addDays(endStr.slice(0, 10), -1) };
}

/** 막대 앞에 붙일 시각(HH:mm). 종일이면 null. */
export const occurrenceTimeText = (o: Occurrence) => (o.allDay ? null : o.startTime);

export const occurrenceAriaLabel = (o: Occurrence) =>
  [
    o.title,
    o.allDay ? t("종일") : `${o.startTime}~${o.endTime}`,
    o.isRecurring && t("반복"),
    o.providerName ?? o.categoryName,
  ]
    .filter(Boolean)
    .join(", ");

/** 날짜별 일정 건수(여러 날에 걸친 일정은 걸친 날마다 센다). 모바일 월 뷰의 점·건수용. */
export function countByDate(occurrences: readonly Occurrence[]): Map<LocalDate, number> {
  const counts = new Map<LocalDate, number>();
  for (const o of occurrences) {
    // 날짜 문자열은 사전순이 곧 시간순이다.
    for (let d = o.startDate; d <= o.endDate; d = addDays(d, 1)) {
      counts.set(d, (counts.get(d) ?? 0) + 1);
    }
  }
  return counts;
}
