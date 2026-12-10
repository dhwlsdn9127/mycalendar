import { t } from "../../i18n";
import { useState } from "react";
import type { ProgressStatus, Recurrence, Schedule } from "../../api/types";
import { Button } from "../../components/Button";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Modal } from "../../components/Modal";
import { Skeleton } from "../../components/Skeleton";
import { ApiError } from "../../api/client";
import { errorMessage } from "../../lib/errorMessages";
import { CategoryBadge } from "../categories/CategoryBadge";
import { useCategories } from "../categories/useCategories";
import { ScheduleFormModal } from "./ScheduleFormModal";
import styles from "./ScheduleDetailModal.module.css";
import { useDeleteSchedule, useSchedule, useToggleCompletion } from "./useScheduleDetail";

interface Props {
  scheduleId: number;
  onClose: () => void;
}

const STATUS_LABEL: Record<ProgressStatus, [string, string]> = {
  NOT_STARTED: ["시작 전", styles.notStarted!],
  IN_PROGRESS: ["진행 중", styles.inProgress!],
  DONE: ["완료", styles.done!],
  OVERDUE: ["기한 초과 미완료", styles.overdue!],
};

const FREQUENCY_LABEL = { DAILY: "매일", WEEKLY: "매주", MONTHLY: "매월", YEARLY: "매년" } as const;

export function periodText(s: Schedule): string {
  if (s.allDay) {
    return t("{range} (종일)", {
      range: s.startDate === s.endDate ? s.startDate : `${s.startDate} ~ ${s.endDate}`,
    });
  }
  return s.startDate === s.endDate
    ? `${s.startDate} ${s.startTime} ~ ${s.endTime}`
    : `${s.startDate} ${s.startTime} ~ ${s.endDate} ${s.endTime}`;
}

export const recurrenceText = (r: Recurrence | null): string =>
  r
    ? `${t(FREQUENCY_LABEL[r.frequency])} · ${r.untilDate ? t("{date}까지", { date: r.untilDate }) : t("종료 없음")}`
    : t("없음");

/** SCR-06 일정 상세. 소유자는 완료·수정·삭제, 공유받은 일정은 읽기 전용(BR-02). */
export function ScheduleDetailModal({ scheduleId, onClose }: Props) {
  const query = useSchedule(scheduleId);
  const categories = useCategories();
  const toggle = useToggleCompletion(scheduleId);
  const remove = useDeleteSchedule(scheduleId);
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const schedule = query.data;

  if (editing && schedule) {
    return (
      <ScheduleFormModal
        mode="edit"
        initial={schedule}
        onClose={() => setEditing(false)}
        onSaved={() => setEditing(false)}
      />
    );
  }

  const shared = schedule?.providerId != null;
  const categoryIndex =
    categories.data?.findIndex((c) => c.categoryId === schedule?.categoryId) ?? -1;
  const recurring = schedule?.recurrence != null;

  const onDelete = () => remove.mutate(undefined, { onSuccess: onClose });

  return (
    <Modal title={shared ? t("일정 상세 (공유받은 일정)") : t("일정 상세")} onClose={onClose}>
      {query.isPending && <Skeleton rows={4} label={t("일정을 불러오는 중")} />}

      {query.isError && (
        <div className={styles.body}>
          <ErrorBanner
            message={errorMessage(query.error)}
            onRetry={
              query.error instanceof ApiError &&
              query.error.status < 500 &&
              query.error.status >= 400
                ? undefined
                : () => void query.refetch()
            }
          />
          <div className={styles.actions}>
            <Button variant="secondary" onClick={onClose}>
              {t("닫기")}
            </Button>
          </div>
        </div>
      )}

      {schedule && (
        <div className={styles.body}>
          {shared && (
            <p className={styles.provider}>
              {t("제공자 {name} · 읽기 전용", { name: schedule.providerName ?? "" })}
            </p>
          )}
          <div className={styles.head}>
            {!shared && categoryIndex >= 0 && (
              <CategoryBadge name={schedule.categoryName} index={categoryIndex} />
            )}
            <h3 className={styles.title}>{schedule.title}</h3>
            <span className={`${styles.status} ${STATUS_LABEL[schedule.progressStatus][1]}`}>
              {t(STATUS_LABEL[schedule.progressStatus][0])}
            </span>
          </div>
          <dl className={styles.fields}>
            <dt>{t("카테고리")}</dt>
            <dd>{schedule.categoryName}</dd>
            <dt>{t("기간")}</dt>
            <dd>{periodText(schedule)}</dd>
            <dt>{t("반복")}</dt>
            <dd>{recurrenceText(schedule.recurrence)}</dd>
            <dt>{t("메모")}</dt>
            <dd className={styles.memo}>{schedule.memo || "-"}</dd>
          </dl>

          {!shared && recurring && (
            <p className={styles.notice}>
              {t("! 반복 일정입니다. 수정·삭제·완료는 모든 회차에 적용됩니다.")}
            </p>
          )}
          {toggle.isError && <ErrorBanner message={errorMessage(toggle.error)} />}

          {confirmDelete ? (
            <div className={styles.confirm} role="alertdialog" aria-label={t("삭제하시겠습니까?")}>
              <p>
                {t("삭제하시겠습니까?")}
                {recurring && t(" 모든 회차가 삭제됩니다.")}
              </p>
              {remove.isError && (
                <p className={styles.error} role="alert">
                  {errorMessage(remove.error)}
                </p>
              )}
              <div className={styles.actions}>
                <Button variant="secondary" onClick={() => setConfirmDelete(false)} autoFocus>
                  {t("취소")}
                </Button>
                <Button variant="danger" busy={remove.isPending} onClick={onDelete}>
                  {t("삭제")}
                </Button>
              </div>
            </div>
          ) : (
            <div className={styles.actions}>
              {shared ? (
                <Button variant="secondary" onClick={onClose}>
                  {t("닫기")}
                </Button>
              ) : (
                <>
                  <Button
                    variant="secondary"
                    busy={toggle.isPending}
                    onClick={() => toggle.mutate(!schedule.completed)}
                  >
                    {schedule.completed ? t("완료 취소") : t("완료 표시")}
                  </Button>
                  <Button variant="secondary" onClick={() => setEditing(true)}>
                    {t("수정")}
                  </Button>
                  <Button variant="danger" onClick={() => setConfirmDelete(true)}>
                    {t("삭제")}
                  </Button>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
