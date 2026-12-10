import FullCalendar, { type CalendarRef } from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/react/daygrid";
import interactionPlugin from "@fullcalendar/react/interaction";
import listPlugin from "@fullcalendar/react/list";
import timeGridPlugin from "@fullcalendar/react/timegrid";
import classicTheme from "@fullcalendar/react/themes/classic";
import jaLocale from "@fullcalendar/react/locales/ja";
import koLocale from "@fullcalendar/react/locales/ko";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { t, useLang } from "../../i18n";
import type { LocalDate, Occurrence } from "../../api/types";
import type { Breakpoint } from "../../lib/useMediaQuery";
import {
  occurrenceAriaLabel,
  occurrencePrefix,
  occurrenceTimeText,
  countByDate,
  occurrencesToEvents,
  toQueryRange,
  VIEW_TYPES,
  type CalendarViewKind,
  type ColorIndex,
} from "./calendarAdapter";
import "@fullcalendar/react/skeleton.css";
import "@fullcalendar/react/themes/classic/theme.css";
import "@fullcalendar/react/themes/classic/palette.css";
import styles from "./CalendarView.module.css";

export interface CalendarViewProps {
  occurrences: readonly Occurrence[];
  view: CalendarViewKind;
  /** 표시할 기간이 속한 날짜(YYYY-MM-DD). */
  anchorDate: LocalDate;
  /** 화면 범위가 바뀔 때마다. to는 그 날을 포함한다. */
  onRangeChange: (from: LocalDate, to: LocalDate) => void;
  onOccurrenceClick: (scheduleId: number, occurrenceDate: LocalDate) => void;
  onDateClick: (date: LocalDate) => void;
  renderLabel?: (occurrence: Occurrence) => ReactNode;
  /** 카테고리·제공자 색 순번. 없으면 기본 색. */
  colorIndex?: ColorIndex;
  /** 모바일: 월 뷰는 점·건수만, 주 뷰는 날짜별 목록. 태블릿: 월 셀 2건 + `+N건`. 없으면 데스크톱. */
  breakpoint?: Breakpoint;
  /** 내 비반복 일정의 마우스 드래그 이동을 허용한다(데스크톱 월/주 뷰). 기본 false. */
  draggable?: boolean;
  /** 드롭 직후. 저장에 실패하면 revert()로 원위치시킨다. minutes는 하루 안 시간 이동(분). */
  onEventDrop?: (
    scheduleId: number,
    delta: { days: number; minutes: number },
    revert: () => void,
  ) => void;
}

const PLUGINS = [dayGridPlugin, timeGridPlugin, listPlugin, interactionPlugin, classicTheme];

/** FullCalendar를 import하는 유일한 파일(PR-18). 일정 날짜는 문자열 그대로 주고받으며 timeZone 'UTC'로 변환을 막는다. */
export function CalendarView({
  occurrences,
  view,
  anchorDate,
  onRangeChange,
  onOccurrenceClick,
  onDateClick,
  renderLabel,
  colorIndex,
  breakpoint,
  draggable = false,
  onEventDrop,
}: CalendarViewProps) {
  const lang = useLang();
  const mobile = breakpoint === "mobile";
  const viewType = mobile && view === "week" ? "listWeek" : VIEW_TYPES[view];
  const summary = mobile && view === "month";
  const counts = useMemo(() => countByDate(occurrences), [occurrences]);
  const ref = useRef<CalendarRef>(null);
  const events = useMemo(
    () => occurrencesToEvents(occurrences, colorIndex, draggable),
    [occurrences, colorIndex, draggable],
  );
  const [initial] = useState({ viewType, anchorDate });

  // view·anchorDate 변경을 라이브러리에 반영한다. 같은 값이면 라이브러리가 무시한다.
  useEffect(() => {
    ref.current?.getApi().changeView(viewType, anchorDate);
  }, [viewType, anchorDate]);

  return (
    <div className={styles.root}>
      <FullCalendar
        ref={ref}
        plugins={PLUGINS}
        locale={lang === "ko" ? koLocale : lang === "ja" ? jaLocale : undefined}
        timeZone="UTC"
        initialView={initial.viewType}
        initialDate={initial.anchorDate}
        headerToolbar={false}
        height="auto"
        dayMaxEvents={breakpoint === "tablet" ? 2 : true}
        moreLinkContent={(info) => t("+{n}건", { n: info.num })}
        moreLinkClick="popover"
        dayCellTopContent={
          summary
            ? (info) => {
                const n = counts.get(info.date.toISOString().slice(0, 10)) ?? 0;
                return (
                  <span className={styles.cellTop}>
                    <span>{info.dayNumberText}</span>
                    {n > 0 && (
                      <span className={styles.count} role="img" aria-label={t("일정 {n}건", { n })}>
                        {n <= 2 ? "●".repeat(n) : t("{n}건", { n })}
                      </span>
                    )}
                  </span>
                );
              }
            : undefined
        }
        allDaySlot
        eventDurationEditable={false}
        // 터치는 길게 눌러야 끌리므로 사실상 끄고 마우스 드래그만 허용한다(SQ-07).
        eventLongPressDelay={86_400_000}
        // 종일 ↔ 시간 지정 전환 금지(SQ-07).
        eventAllow={(drop, event) => drop.allDay === event?.allDay}
        eventDrop={(info) => {
          const o = info.event.extendedProps.occurrence as Occurrence;
          const ms = info.delta.milliseconds ?? 0;
          onEventDrop?.(
            o.scheduleId,
            { days: info.delta.days, minutes: Math.round(ms / 60000) },
            info.revert,
          );
        }}
        slotEventOverlap={false}
        events={summary ? [] : events}
        datesSet={(info) => {
          const r = toQueryRange(info.startStr, info.endStr);
          onRangeChange(r.from, r.to);
        }}
        dateClick={(info) => onDateClick(info.dateStr.slice(0, 10))}
        eventClick={(info) => {
          const o = info.event.extendedProps.occurrence as Occurrence;
          onOccurrenceClick(o.scheduleId, o.startDate);
        }}
        eventContent={(info) => {
          const o = info.event.extendedProps.occurrence as Occurrence;
          if (renderLabel) return renderLabel(o);
          const time = occurrenceTimeText(o);
          return (
            <span className={styles.label} aria-label={occurrenceAriaLabel(o)}>
              {time && <span className={styles.time}>{time} </span>}
              <span className={styles.prefix}>{occurrencePrefix(o)}</span>
              {o.providerId !== null && " "}
              <span className={styles.title}>{o.title}</span>
              {o.isRecurring && (
                <span className={styles.recur} aria-hidden="true">
                  {" "}
                  r
                </span>
              )}
            </span>
          );
        }}
      />
    </div>
  );
}
