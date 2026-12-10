import { t } from "../../i18n";
import { useId, useRef, useState, type FormEvent } from "react";
import { ApiError } from "../../api/client";
import type { FieldErrorCode, LocalDate, RecurrenceFrequency, Schedule } from "../../api/types";
import { Button } from "../../components/Button";
import { Modal } from "../../components/Modal";
import { TextField } from "../../components/TextField";
import { todayKst } from "../../lib/dateString";
import { errorMessage, fieldErrorMessage, LOAD_FAILED_MESSAGE } from "../../lib/errorMessages";
import { length, SCHEDULE_MEMO_MAX, SCHEDULE_TITLE_MAX } from "../../lib/validation";
import { useCategories } from "../categories/useCategories";
import {
  DEFAULT_END_TIME,
  DEFAULT_START_TIME,
  initialFormState,
  isDirty,
  toRequest,
  validateScheduleForm,
  type FormErrors,
  type ScheduleFormState,
} from "./scheduleForm";
import styles from "./ScheduleFormModal.module.css";
import { useCreateSchedule, useUpdateSchedule } from "./useSchedules";

interface Props {
  mode: "create" | "edit";
  /** 수정할 일정(edit). */
  initial?: Schedule;
  /** 등록 시 시작일·종료일 기본값(날짜 칸 클릭). 없으면 오늘. */
  defaultDate?: LocalDate;
  onClose: () => void;
  onSaved: (schedule: Schedule) => void;
}

const FREQUENCIES: [RecurrenceFrequency | "", string][] = [
  ["", "없음"],
  ["DAILY", "매일"],
  ["WEEKLY", "매주"],
  ["MONTHLY", "매월"],
  ["YEARLY", "매년"],
];

const FIELD_KEYS = [
  "title",
  "memo",
  "startDate",
  "startTime",
  "endDate",
  "endTime",
  "recurrence.untilDate",
] as const;

/** SCR-05 일정 등록·수정 모달. */
export function ScheduleFormModal({ mode, initial, defaultDate, onClose, onSaved }: Props) {
  const [baseline] = useState(() => initialFormState(initial, defaultDate ?? todayKst()));
  const [form, setForm] = useState<ScheduleFormState>(baseline);
  const [touched, setTouched] = useState<Set<string>>(new Set());
  const [submitted, setSubmitted] = useState(false);
  const [serverErrors, setServerErrors] = useState<FormErrors>({});
  const [formError, setFormError] = useState("");
  const [confirmLeave, setConfirmLeave] = useState(false);
  const ids = useId();
  const formRef = useRef<HTMLFormElement>(null);

  const categories = useCategories();
  const create = useCreateSchedule();
  const update = useUpdateSchedule();
  const pending = create.isPending || update.isPending;

  const defaultCategory = categories.data?.find((c) => c.isDefault) ?? categories.data?.[0];
  const categoryId = form.categoryId || (defaultCategory ? String(defaultCategory.categoryId) : "");

  const clientErrors = validateScheduleForm(form);
  const errorOf = (key: (typeof FIELD_KEYS)[number]): string | undefined => {
    const code: FieldErrorCode | undefined =
      serverErrors[key] ?? (submitted || touched.has(key) ? clientErrors[key] : undefined);
    return code ? fieldErrorMessage(key.split(".").pop()!, code) : undefined;
  };

  const change = (patch: Partial<ScheduleFormState>, keys: string[] = []) => {
    setForm((f) => ({ ...f, ...patch }));
    setFormError("");
    setServerErrors((s) => {
      const next = { ...s };
      for (const k of keys) delete next[k as keyof FormErrors];
      return next;
    });
  };
  const touch = (key: string) => setTouched((t) => new Set(t).add(key));
  const blur = (key: string) => () => touch(key);

  const requestClose = () => (isDirty(form, baseline) ? setConfirmLeave(true) : onClose());

  const onStartDate = (v: string) => {
    // 시작일을 바꿨을 때 종료일이 앞서면 시작일로 맞춘다.
    const endDate = form.endDate < v ? v : form.endDate;
    change({ startDate: v, endDate }, ["startDate", "endDate"]);
  };

  const onAllDay = (allDay: boolean) =>
    change({
      allDay,
      startTime: form.startTime || DEFAULT_START_TIME,
      endTime: form.endTime || DEFAULT_END_TIME,
    });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (pending) return;
    setSubmitted(true);
    setServerErrors({});
    setFormError("");
    const errors = validateScheduleForm(form);
    const first = FIELD_KEYS.find((k) => errors[k]);
    if (first || !categoryId) {
      // 오류가 그려진 뒤 첫 오류 필드로 포커스(9-style 4.2).
      if (first)
        setTimeout(() =>
          formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
        );
      return;
    }
    const body = toRequest(form, Number(categoryId), mode);
    try {
      const saved =
        mode === "edit" && initial
          ? await update.mutateAsync({ scheduleId: initial.scheduleId, body })
          : await create.mutateAsync(body);
      onSaved(saved);
    } catch (err) {
      // 입력은 그대로 둔다. 필드 오류는 필드 아래, 나머지는 폼 하단에 보인다.
      const fields = err instanceof ApiError ? err.fields : undefined;
      const mapped: FormErrors = {};
      for (const k of FIELD_KEYS) if (fields?.[k]) mapped[k] = fields[k];
      setServerErrors(mapped);
      setFormError(Object.keys(mapped).length ? "" : errorMessage(err));
    }
  };

  const fid = (k: string) => `${ids}-${k}`;
  const timed = !form.allDay;

  return (
    <Modal title={mode === "edit" ? t("일정 수정") : t("일정 등록")} onClose={requestClose}>
      <form ref={formRef} className={styles.form} onSubmit={submit} noValidate>
        {mode === "edit" && initial?.recurrence && (
          <p className={styles.notice} role="note">
            <span aria-hidden="true">! </span>
            {t("반복 일정입니다. 수정하면 모든 회차에 적용됩니다.")}
          </p>
        )}

        <TextField
          label={t("제목 *")}
          value={form.title}
          onChange={(e) => change({ title: e.target.value }, ["title"])}
          onBlur={blur("title")}
          hint={`${length(form.title)}/${SCHEDULE_TITLE_MAX}`}
          error={errorOf("title")}
          autoComplete="off"
          required
        />

        <div className={styles.field}>
          <label htmlFor={fid("category")} className={styles.label}>
            {t("카테고리")}
          </label>
          {categories.isError ? (
            <div className={styles.inline}>
              <p role="alert" className={styles.error}>
                {t(LOAD_FAILED_MESSAGE)}
              </p>
              <Button variant="secondary" onClick={() => void categories.refetch()}>
                {t("다시 시도")}
              </Button>
            </div>
          ) : (
            <select
              id={fid("category")}
              className={styles.select}
              value={categoryId}
              disabled={categories.isPending}
              onChange={(e) => change({ categoryId: e.target.value })}
            >
              {categories.isPending && <option value="">{t("불러오는 중")}</option>}
              {categories.data?.map((c) => (
                <option key={c.categoryId} value={c.categoryId}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
        </div>

        <label className={styles.check}>
          <input
            type="checkbox"
            checked={form.allDay}
            onChange={(e) => onAllDay(e.target.checked)}
          />
          {t("종일")}
        </label>

        <div className={styles.row}>
          <TextField
            label={t("시작일")}
            type="date"
            value={form.startDate}
            onChange={(e) => onStartDate(e.target.value)}
            onBlur={blur("startDate")}
            error={errorOf("startDate")}
          />
          {timed && (
            <TextField
              label={t("시작 시간")}
              type="time"
              value={form.startTime}
              onChange={(e) => change({ startTime: e.target.value }, ["startTime", "endDate"])}
              onBlur={blur("startTime")}
              error={errorOf("startTime")}
            />
          )}
        </div>
        <div className={styles.row}>
          <TextField
            label={t("종료일")}
            type="date"
            value={form.endDate}
            onChange={(e) => change({ endDate: e.target.value }, ["endDate"])}
            onBlur={blur("endDate")}
            error={errorOf("endDate")}
          />
          {timed && (
            <TextField
              label={t("종료 시간")}
              type="time"
              value={form.endTime}
              onChange={(e) => change({ endTime: e.target.value }, ["endTime", "endDate"])}
              onBlur={blur("endTime")}
              error={errorOf("endTime")}
            />
          )}
        </div>

        <div className={styles.field}>
          <label htmlFor={fid("frequency")} className={styles.label}>
            {t("반복")}
          </label>
          <select
            id={fid("frequency")}
            className={styles.select}
            value={form.frequency}
            onChange={(e) => change({ frequency: e.target.value as RecurrenceFrequency | "" })}
          >
            {FREQUENCIES.map(([v, label]) => (
              <option key={v} value={v}>
                {t(label)}
              </option>
            ))}
          </select>
        </div>

        {form.frequency && (
          <fieldset className={styles.until}>
            <legend className={styles.label}>{t("반복 종료")}</legend>
            <label className={styles.check}>
              <input
                type="radio"
                name={fid("until")}
                checked={form.untilMode === "none"}
                onChange={() => change({ untilMode: "none" }, ["recurrence.untilDate"])}
              />
              {t("종료 없음")}
            </label>
            <label className={styles.check}>
              <input
                type="radio"
                name={fid("until")}
                checked={form.untilMode === "date"}
                onChange={() => change({ untilMode: "date" })}
              />
              {t("종료일")}
            </label>
            {form.untilMode === "date" && (
              <TextField
                label={t("반복 종료일")}
                type="date"
                value={form.untilDate}
                onChange={(e) => change({ untilDate: e.target.value }, ["recurrence.untilDate"])}
                onBlur={blur("recurrence.untilDate")}
                error={errorOf("recurrence.untilDate")}
              />
            )}
          </fieldset>
        )}

        <div className={styles.field}>
          <label htmlFor={fid("memo")} className={styles.label}>
            {t("메모")}
          </label>
          <textarea
            id={fid("memo")}
            className={styles.textarea}
            rows={3}
            value={form.memo}
            onChange={(e) => change({ memo: e.target.value }, ["memo"])}
            onBlur={blur("memo")}
            aria-invalid={errorOf("memo") ? true : undefined}
            aria-describedby={`${fid("memo")}-hint`}
          />
          <p id={`${fid("memo")}-hint`} className={styles.hint}>
            {length(form.memo)}/{SCHEDULE_MEMO_MAX}
          </p>
          {errorOf("memo") && (
            <p role="alert" className={styles.error}>
              <span aria-hidden="true">! </span>
              {errorOf("memo")}
            </p>
          )}
        </div>

        {formError && (
          <p role="alert" className={styles.error}>
            <span aria-hidden="true">! </span>
            {formError}
          </p>
        )}

        {confirmLeave ? (
          <div
            className={styles.confirm}
            role="alertdialog"
            aria-label={t("저장하지 않고 나갈까요?")}
          >
            <p>{t("저장하지 않고 나갈까요?")}</p>
            <div className={styles.actions}>
              <Button variant="secondary" onClick={() => setConfirmLeave(false)} autoFocus>
                {t("계속 편집")}
              </Button>
              <Button variant="danger" onClick={onClose}>
                {t("나가기")}
              </Button>
            </div>
          </div>
        ) : (
          <div className={styles.actions}>
            <Button variant="secondary" onClick={requestClose}>
              {t("취소")}
            </Button>
            <Button type="submit" busy={pending} disabled={categories.isError || !categoryId}>
              {t("저장")}
            </Button>
          </div>
        )}
      </form>
    </Modal>
  );
}
