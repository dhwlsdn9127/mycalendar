import { t } from "../../i18n";
import type { Schedule } from "../../api/types";
import { providerColor } from "../../lib/display";
import { CategoryBadge } from "../categories/CategoryBadge";
import { STATUS_LABELS } from "./ScheduleFilter";
import styles from "./ScheduleList.module.css";

const FREQ_LABEL = { DAILY: "매일", WEEKLY: "매주", MONTHLY: "매월", YEARLY: "매년" } as const;
const STATUS_CLASS = {
  NOT_STARTED: styles.notStarted,
  IN_PROGRESS: styles.inProgress,
  DONE: styles.done,
  OVERDUE: styles.overdue,
} as const;

const md = (d: string) => d.slice(5).replace("-", "/");
const hm = (t: string | null) => (t ?? "").slice(0, 5);

/** 기간 표시. 문자열 조각만 쓴다(Date 변환 없음). 반복은 첫 회차 기준. */
export function formatPeriod(s: Schedule): string {
  const sameDay = s.startDate === s.endDate;
  if (s.allDay)
    return sameDay
      ? t("{range} 종일", { range: md(s.startDate) })
      : t("{range} 종일", { range: `${md(s.startDate)}~${md(s.endDate)}` });
  return sameDay
    ? `${md(s.startDate)} ${hm(s.startTime)}~${hm(s.endTime)}`
    : `${md(s.startDate)} ${hm(s.startTime)}~${md(s.endDate)} ${hm(s.endTime)}`;
}

interface Props {
  schedules: Schedule[];
  /** 내 카테고리 id 순서(배지 색 순번, BR-24). */
  categoryIds: number[];
  /** 승인 제공자 id 순서(제공자 색 순번, BR-17). */
  providerIds: number[];
  onOpen: (scheduleId: number) => void;
  onToggle: (scheduleId: number, completed: boolean) => void;
}

/** SCR-04 목록. 행 전체가 버튼이고 완료 체크박스는 별도 컨트롤이다. */
export function ScheduleList({ schedules, categoryIds, providerIds, onOpen, onToggle }: Props) {
  return (
    <ul className={styles.list}>
      {schedules.map((s) => {
        const shared = s.providerId !== null;
        const freq = s.recurrence ? ` (${t(FREQ_LABEL[s.recurrence.frequency])})` : "";
        const pIdx = providerIds.indexOf(s.providerId ?? -1);
        return (
          <li key={s.scheduleId} className={styles.row}>
            <span className={styles.toggle}>
              {!shared && (
                <input
                  type="checkbox"
                  checked={s.completed}
                  aria-label={t("{title} 완료", { title: s.title })}
                  onChange={() => onToggle(s.scheduleId, !s.completed)}
                />
              )}
            </span>
            <button type="button" className={styles.open} onClick={() => onOpen(s.scheduleId)}>
              {shared ? (
                <span
                  className={styles.dot}
                  aria-hidden="true"
                  style={{ background: providerColor(Math.max(pIdx, 0)) }}
                />
              ) : (
                <CategoryBadge
                  name={s.categoryName}
                  index={Math.max(categoryIds.indexOf(s.categoryId), 0)}
                />
              )}
              <span className={styles.title}>
                {s.title}
                {freq}
              </span>
              <span className={styles.period}>{formatPeriod(s)}</span>
              <span className={styles.provider}>{shared ? s.providerName : t("내 일정")}</span>
              <span className={`${styles.status} ${STATUS_CLASS[s.progressStatus]}`}>
                {t(STATUS_LABELS[s.progressStatus])}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
