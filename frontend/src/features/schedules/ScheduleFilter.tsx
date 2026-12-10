import { t } from "../../i18n";
import type { ReactNode } from "react";
import type { ProgressStatus } from "../../api/types";
import { Button } from "../../components/Button";
import { useApprovedProviders } from "../shareRequests/useShareRequests";
import { useCategories } from "../categories/useCategories";
import styles from "./ScheduleFilter.module.css";
import {
  EMPTY_FILTER,
  hasFilter,
  isRangeReversed,
  type ScheduleFilterState,
} from "./useScheduleList";

export const STATUS_LABELS: Record<ProgressStatus, string> = {
  NOT_STARTED: "시작 전",
  IN_PROGRESS: "진행 중",
  DONE: "완료",
  OVERDUE: "기한 초과 미완료",
};

const toggle = <T,>(list: T[], v: T) =>
  list.includes(v) ? list.filter((x) => x !== v) : [...list, v];

function Group({ legend, children }: { legend: string; children: ReactNode }) {
  return (
    <fieldset className={styles.group}>
      <legend className={styles.legend}>{legend}</legend>
      {children}
    </fieldset>
  );
}

function Check({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: () => void;
}) {
  return (
    <label className={styles.check}>
      <input type="checkbox" checked={checked} onChange={onChange} /> {label}
    </label>
  );
}

interface Props {
  value: ScheduleFilterState;
  onChange: (next: ScheduleFilterState) => void;
}

/** SCR-04 필터(인라인). 모바일 시트·적용 버튼은 FE-12. */
export function ScheduleFilter({ value, onChange }: Props) {
  const { providers } = useApprovedProviders();
  const categories = useCategories();
  const set = (patch: Partial<ScheduleFilterState>) => onChange({ ...value, ...patch });
  const reversed = isRangeReversed(value);

  return (
    <form className={styles.root} aria-label={t("일정 필터")} onSubmit={(e) => e.preventDefault()}>
      <Group legend={t("공유 제공자")}>
        <Check
          label={t("내 일정")}
          checked={value.mine}
          onChange={() => set({ mine: !value.mine })}
        />
        {providers.map((p) => (
          <Check
            key={p.id}
            label={p.name}
            checked={value.providerIds.includes(p.id)}
            onChange={() => set({ providerIds: toggle(value.providerIds, p.id) })}
          />
        ))}
      </Group>
      <Group legend={t("카테고리")}>
        {(categories.data ?? []).map((c) => (
          <Check
            key={c.categoryId}
            label={c.name}
            checked={value.categoryIds.includes(c.categoryId)}
            onChange={() => set({ categoryIds: toggle(value.categoryIds, c.categoryId) })}
          />
        ))}
      </Group>
      <Group legend={t("진행 상태")}>
        {(Object.keys(STATUS_LABELS) as ProgressStatus[]).map((s) => (
          <Check
            key={s}
            label={t(STATUS_LABELS[s])}
            checked={value.statuses.includes(s)}
            onChange={() => set({ statuses: toggle(value.statuses, s) })}
          />
        ))}
      </Group>
      <Group legend={t("기간")}>
        <input
          type="date"
          className={styles.date}
          aria-label={t("기간 시작일")}
          aria-invalid={reversed}
          value={value.from}
          onChange={(e) => set({ from: e.target.value })}
        />
        <span aria-hidden="true">~</span>
        <input
          type="date"
          className={styles.date}
          aria-label={t("기간 종료일")}
          aria-invalid={reversed}
          value={value.to}
          onChange={(e) => set({ to: e.target.value })}
        />
        {reversed && (
          <p className={styles.error} role="alert">
            <span aria-hidden="true">! </span>
            {t("시작일이 종료일보다 늦을 수 없습니다")}
          </p>
        )}
      </Group>
      <Button
        variant="secondary"
        disabled={!hasFilter(value)}
        onClick={() => onChange(EMPTY_FILTER)}
      >
        {t("조건 초기화")}
      </Button>
    </form>
  );
}
