import { useMemo, useState } from "react";
import type { LocalDate } from "../api/types";
import { Button } from "../components/Button";
import { ErrorBanner } from "../components/ErrorBanner";
import { Skeleton } from "../components/Skeleton";
import { CalendarFilter } from "../features/calendar/CalendarFilter";
import {
  filterOccurrences,
  toggleId,
  type HiddenSets,
} from "../features/calendar/occurrenceFilter";
import { FilterSheet } from "../features/calendar/FilterSheet";
import { CalendarView } from "../features/calendar/CalendarView";
import { shiftOccurrence, type CalendarViewKind } from "../features/calendar/calendarAdapter";
import { useOccurrences } from "../features/calendar/useOccurrences";
import { useCategories } from "../features/categories/useCategories";
import { ScheduleDetailModal } from "../features/schedules/ScheduleDetailModal";
import { ScheduleFormModal } from "../features/schedules/ScheduleFormModal";
import { useMoveSchedule } from "../features/schedules/useSchedules";
import { useApprovedProviders } from "../features/shareRequests/useShareRequests";
import {
  addDays,
  addMonths,
  parseDate,
  startOfMonth,
  startOfWeek,
  todayKst,
} from "../lib/dateString";
import { intlLocale, t, useLang } from "../i18n";
import { errorMessage } from "../lib/errorMessages";
import { useBreakpoint } from "../lib/useMediaQuery";
import styles from "./CalendarPage.module.css";

const VIEWS: [CalendarViewKind, string][] = [
  ["month", "월"],
  ["week", "주"],
  ["day", "일"],
];

// 날짜 문자열을 UTC 자정으로 읽어 UTC로 포맷한다(시간대 변환 없음).
function fmt(date: LocalDate, opts: Intl.DateTimeFormatOptions): string {
  const [y, m, d] = parseDate(date)!;
  return new Intl.DateTimeFormat(intlLocale(), { ...opts, timeZone: "UTC" }).format(
    Date.UTC(y, m - 1, d),
  );
}

function title(view: CalendarViewKind, anchor: LocalDate): string {
  if (view === "month") return fmt(anchor, { year: "numeric", month: "long" });
  if (view === "day") {
    return t("{date} ({weekday})", {
      date: fmt(anchor, { year: "numeric", month: "long", day: "numeric" }),
      weekday: fmt(anchor, { weekday: "short" }),
    });
  }
  const start = startOfWeek(anchor);
  return t("{start} ~ {end}", {
    start: fmt(start, { year: "numeric", month: "long", day: "numeric" }),
    end: fmt(addDays(start, 6), { month: "long", day: "numeric" }),
  });
}

function move(view: CalendarViewKind, anchor: LocalDate, dir: 1 | -1): LocalDate {
  if (view === "month") return addMonths(startOfMonth(anchor), dir);
  return addDays(anchor, dir * (view === "week" ? 7 : 1));
}

/** SCR-03 캘린더. 모바일은 처음 진입할 때만 일 뷰로 시작하고 이후 선택한 뷰를 유지한다(PQ-07). */
export function CalendarPage() {
  useLang();
  const breakpoint = useBreakpoint();
  const [view, setView] = useState<CalendarViewKind>(breakpoint === "mobile" ? "day" : "month");
  const [anchor, setAnchor] = useState<LocalDate>(todayKst);
  const [range, setRange] = useState<{ from: LocalDate; to: LocalDate } | null>(null);
  const [form, setForm] = useState<{ defaultDate?: LocalDate } | null>(null);

  const [detailId, setDetailId] = useState<number | null>(null);
  // 체크 해제된 id만 들고 있어 처음엔 전체 선택이고 새 카테고리·제공자도 선택 상태다(BR-23). 뷰·기간 이동 중 유지(SQ-01).
  const [hidden, setHidden] = useState<HiddenSets>({
    categoryIds: new Set(),
    providerIds: new Set(),
  });

  const occurrences = useOccurrences(range?.from ?? null, range?.to ?? null);
  const categories = useCategories();
  const { providers, isError: providersError } = useApprovedProviders();
  const label = title(view, anchor);
  const move_ = useMoveSchedule();
  const [dragError, setDragError] = useState<string | null>(null);

  const visible = useMemo(
    () => filterOccurrences(occurrences.data ?? [], hidden),
    [occurrences.data, hidden],
  );
  const colorIndex = useMemo(
    () => ({
      categories: new Map((categories.data ?? []).map((c, i) => [c.categoryId, i])),
      providers: new Map(providers.map((p, i) => [p.id, i])),
    }),
    [categories.data, providers],
  );
  const nothingChecked =
    (categories.data?.length ?? 0) > 0 &&
    categories.data!.every((c) => hidden.categoryIds.has(c.categoryId)) &&
    providers.every((p) => hidden.providerIds.has(p.id));

  const filter = (
    <CalendarFilter
      categories={categories.data ?? []}
      providers={providers}
      hidden={hidden}
      onToggleCategory={(id) =>
        setHidden((h) => ({ ...h, categoryIds: toggleId(h.categoryIds, id) }))
      }
      onToggleProvider={(id) =>
        setHidden((h) => ({ ...h, providerIds: toggleId(h.providerIds, id) }))
      }
    />
  );

  return (
    <div className={styles.page}>
      <div className={styles.toolbar}>
        <div className={styles.nav}>
          <Button
            variant="secondary"
            aria-label={t("이전")}
            onClick={() => setAnchor(move(view, anchor, -1))}
          >
            &lt;
          </Button>
          <Button
            variant="secondary"
            aria-label={t("다음")}
            onClick={() => setAnchor(move(view, anchor, 1))}
          >
            &gt;
          </Button>
          <Button variant="secondary" onClick={() => setAnchor(todayKst())}>
            {t("오늘")}
          </Button>
        </div>
        <h1 className={styles.title} aria-live="polite">
          {label}
        </h1>
        <div className={styles.views} role="group" aria-label={t("보기 전환")}>
          {VIEWS.map(([kind, text]) => (
            <button
              key={kind}
              type="button"
              className={styles.toggle}
              aria-pressed={view === kind}
              onClick={() => setView(kind)}
            >
              {t(text)}
            </button>
          ))}
        </div>
        {breakpoint !== "desktop" && <FilterSheet>{filter}</FilterSheet>}
        <Button className={styles.add} onClick={() => setForm({})}>
          {t("+ 일정 추가")}
        </Button>
      </div>

      <div className={styles.layout}>
        <div className={styles.side}>
          {categories.isError && (
            <ErrorBanner
              message={errorMessage(categories.error)}
              onRetry={() => void categories.refetch()}
            />
          )}
          {providersError && <ErrorBanner />}
          {breakpoint === "desktop" && filter}
        </div>
        <div className={styles.main}>
          {occurrences.isError && (
            <ErrorBanner
              message={errorMessage(occurrences.error)}
              onRetry={() => void occurrences.refetch()}
            />
          )}
          {dragError && <ErrorBanner message={dragError} />}
          {occurrences.isFetching && !occurrences.isError && (
            <Skeleton rows={1} label={t("일정을 불러오는 중")} />
          )}
          {nothingChecked ? (
            <p className={styles.empty}>{t("표시할 카테고리·제공자를 선택하세요")}</p>
          ) : (
            occurrences.isSuccess &&
            visible.length === 0 && (
              <p className={styles.empty}>
                {t("이 기간에 일정이 없습니다.")}{" "}
                <Button variant="secondary" onClick={() => setForm({})}>
                  {t("일정 추가")}
                </Button>
              </p>
            )
          )}

          <CalendarView
            occurrences={visible}
            colorIndex={colorIndex}
            view={view}
            anchorDate={anchor}
            onRangeChange={(from, to) =>
              setRange((r) => (r?.from === from && r.to === to ? r : { from, to }))
            }
            onOccurrenceClick={(scheduleId) => setDetailId(scheduleId)}
            breakpoint={breakpoint}
            draggable={breakpoint === "desktop" && view !== "day"}
            onEventDrop={(scheduleId, delta, revert) => {
              const o = (occurrences.data ?? []).find((x) => x.scheduleId === scheduleId);
              if (!o) return revert();
              setDragError(null);
              move_.mutate(
                { scheduleId, to: shiftOccurrence(o, delta) },
                {
                  onError: (e) => {
                    revert();
                    setDragError(errorMessage(e));
                  },
                },
              );
            }}
            onDateClick={(date) => {
              // 모바일 월 뷰는 날짜를 누르면 그 날의 일 뷰로 간다(SQ-09).
              if (breakpoint === "mobile" && view === "month") {
                setAnchor(date);
                setView("day");
              } else setForm({ defaultDate: date });
            }}
          />
        </div>
      </div>

      {detailId !== null && (
        <ScheduleDetailModal scheduleId={detailId} onClose={() => setDetailId(null)} />
      )}

      {form && (
        <ScheduleFormModal
          mode="create"
          defaultDate={form.defaultDate}
          onClose={() => setForm(null)}
          onSaved={() => setForm(null)}
        />
      )}
    </div>
  );
}
