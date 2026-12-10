import { t } from "../i18n";
import { useState } from "react";
import { Button } from "../components/Button";
import { ErrorBanner } from "../components/ErrorBanner";
import { Skeleton } from "../components/Skeleton";
import { FilterSheet } from "../features/calendar/FilterSheet";
import { useCategories } from "../features/categories/useCategories";
import { ScheduleDetailModal } from "../features/schedules/ScheduleDetailModal";
import { ScheduleFilter } from "../features/schedules/ScheduleFilter";
import { ScheduleFormModal } from "../features/schedules/ScheduleFormModal";
import { ScheduleList } from "../features/schedules/ScheduleList";
import {
  DEFAULT_SORT,
  EMPTY_FILTER,
  hasFilter,
  isRangeReversed,
  toListParams,
  useScheduleList,
  useToggleCompletion,
  type ScheduleFilterState,
  type ScheduleSort,
} from "../features/schedules/useScheduleList";
import { useApprovedProviders } from "../features/shareRequests/useShareRequests";
import { errorMessage } from "../lib/errorMessages";
import { useBreakpoint } from "../lib/useMediaQuery";
import styles from "./ScheduleListPage.module.css";

/** 모바일·태블릿 시트 안 필터. 고르는 값은 초안이고 `적용`을 눌러야 부모 필터(=쿼리)에 반영된다(WQ-03). */
function ApplySheetBody({
  value,
  onApply,
}: {
  value: ScheduleFilterState;
  onApply: (next: ScheduleFilterState) => void;
}) {
  const [draft, setDraft] = useState(value);
  return (
    <>
      <ScheduleFilter value={draft} onChange={setDraft} />
      <div className={styles.sheetActions}>
        <Button disabled={isRangeReversed(draft)} onClick={() => onApply(draft)}>
          {t("적용")}
        </Button>
      </div>
    </>
  );
}

/** SCR-04 일정 목록. 필터·정렬은 컴포넌트 state다(문서에 URL 동기화 요구 없음). */
export function ScheduleListPage() {
  const [filter, setFilter] = useState<ScheduleFilterState>(EMPTY_FILTER);
  const [sort, setSort] = useState<ScheduleSort>(DEFAULT_SORT);
  const [openId, setOpenId] = useState<number | null>(null);
  const [creating, setCreating] = useState(false);

  const inline = useBreakpoint() === "desktop";
  const list = useScheduleList(toListParams(filter, sort));
  const toggle = useToggleCompletion();
  const categories = useCategories();
  const { providers } = useApprovedProviders();
  const filtered = hasFilter(filter);
  const items = list.data ?? [];

  return (
    <div className={styles.page}>
      {inline && (
        <aside aria-label={t("필터")}>
          <ScheduleFilter value={filter} onChange={setFilter} />
        </aside>
      )}
      <section className={styles.main} aria-labelledby="schedule-list-title">
        <div className={styles.toolbar}>
          <h1 id="schedule-list-title" className={styles.title}>
            {t("일정 목록")}
          </h1>
          <div className={styles.sort}>
            <label htmlFor="sort-key">{t("정렬")}</label>
            <select
              id="sort-key"
              className={styles.select}
              value={sort.sort}
              onChange={(e) => setSort({ ...sort, sort: e.target.value as ScheduleSort["sort"] })}
            >
              <option value="start">{t("시작 일시")}</option>
              <option value="end">{t("종료 일시")}</option>
            </select>
            <select
              aria-label={t("정렬 방향")}
              className={styles.select}
              value={sort.order}
              onChange={(e) => setSort({ ...sort, order: e.target.value as ScheduleSort["order"] })}
            >
              <option value="asc">{t("오름차순")}</option>
              <option value="desc">{t("내림차순")}</option>
            </select>
          </div>
          {!inline && (
            <FilterSheet>
              {(close) => (
                <ApplySheetBody
                  value={filter}
                  onApply={(next) => {
                    setFilter(next);
                    close();
                  }}
                />
              )}
            </FilterSheet>
          )}
          <Button onClick={() => setCreating(true)}>{t("+ 일정 추가")}</Button>
        </div>

        {list.isError && (
          <ErrorBanner message={errorMessage(list.error)} onRetry={() => void list.refetch()} />
        )}
        {toggle.isError && <ErrorBanner message={errorMessage(toggle.error)} />}
        {list.isPending && <Skeleton rows={5} label={t("일정을 불러오는 중")} />}
        {list.isSuccess && items.length === 0 && (
          <p className={styles.empty}>
            {filtered ? t("조건에 맞는 일정이 없습니다.") : t("아직 일정이 없습니다.")}{" "}
            {filtered ? (
              <Button variant="secondary" onClick={() => setFilter(EMPTY_FILTER)}>
                {t("조건 초기화")}
              </Button>
            ) : (
              <Button variant="secondary" onClick={() => setCreating(true)}>
                {t("일정 추가")}
              </Button>
            )}
          </p>
        )}
        {items.length > 0 && (
          <>
            <ScheduleList
              schedules={items}
              categoryIds={(categories.data ?? []).map((c) => c.categoryId)}
              providerIds={providers.map((p) => p.id)}
              onOpen={setOpenId}
              onToggle={(scheduleId, completed) => toggle.mutate({ scheduleId, completed })}
            />
            <p className={styles.count}>
              {filtered
                ? t("{n}건 (필터 적용)", { n: items.length })
                : t("{n}건", { n: items.length })}
            </p>
          </>
        )}
      </section>

      {openId !== null && (
        <ScheduleDetailModal scheduleId={openId} onClose={() => setOpenId(null)} />
      )}
      {creating && (
        <ScheduleFormModal
          mode="create"
          onClose={() => setCreating(false)}
          onSaved={() => setCreating(false)}
        />
      )}
    </div>
  );
}
